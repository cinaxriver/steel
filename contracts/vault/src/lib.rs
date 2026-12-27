#![no_std]

use soroban_sdk::{
    Address, Env, IntoVal, Symbol, Vec,
    auth::{ContractContext, InvokerContractAuthEntry, SubContractInvocation},
    contract, contractclient, contracterror, contractimpl, contracttype, panic_with_error, token,
    vec,
};

const FULL: i128 = 10_000;
const LOW: i128 = 2_500;
const HIGH: i128 = 7_500;
const TOLERANCE: i128 = 300;
const UNIT: i128 = 100_000_000_000_000;
const DUST: i128 = 1_000_000;
const STALE: u64 = 900;
const PATIENCE: u64 = 60;
const DAY: u32 = 17_280;
const KEEP: u32 = 30 * DAY;

#[contracttype]
pub enum Asset {
    Stellar(Address),
    Other(Symbol),
}

#[contracttype]
pub struct PriceData {
    pub price: i128,
    pub timestamp: u64,
}

#[contractclient(name = "OracleClient")]
pub trait Oracle {
    fn lastprice(env: Env, asset: Asset) -> Option<PriceData>;
}

#[contractclient(name = "SignalClient")]
pub trait Signal {
    fn signal(env: Env, round: u64) -> Option<u32>;
}

#[contractclient(name = "RouterClient")]
pub trait Router {
    fn router_pair_for(env: Env, token_a: Address, token_b: Address) -> Address;
    fn swap_exact_tokens_for_tokens(
        env: Env,
        amount_in: i128,
        amount_out_min: i128,
        path: Vec<Address>,
        to: Address,
        deadline: u64,
    ) -> Vec<i128>;
}

#[contracttype]
#[derive(Clone)]
pub struct Config {
    pub steel: Address,
    pub oracle: Address,
    pub router: Address,
    pub xlm: Address,
    pub usdc: Address,
    pub asset: Symbol,
    pub slot: u64,
    pub cap: u32,
}

#[contracttype]
#[derive(Clone, Default)]
pub struct Book {
    pub xlm: i128,
    pub usdc: i128,
    pub shares: i128,
    pub traded: u64,
}

#[contracttype]
enum Key {
    Config,
    Book,
    Shares(Address),
    Trade(u64),
}

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
pub enum Error {
    BadConfig = 1,
    BadAmount = 2,
    NoPrice = 3,
    NoSignal = 4,
    AlreadyTraded = 5,
}

#[contract]
pub struct Vault;

#[contractimpl]
impl Vault {
    pub fn __constructor(env: Env, config: Config) {
        if config.slot == 0 || i128::from(config.cap) > FULL {
            panic_with_error!(&env, Error::BadConfig);
        }
        env.storage().instance().set(&Key::Config, &config);
    }

    pub fn deposit(env: Env, from: Address, amount: i128) -> i128 {
        from.require_auth();
        let config = Self::config(env.clone());
        let mut book = Self::book(env.clone());
        let minted = if book.shares == 0 {
            amount
        } else {
            amount * book.shares / worth(&book, price(&env, &config))
        };
        if minted <= 0 {
            panic_with_error!(&env, Error::BadAmount);
        }
        token::Client::new(&env, &config.xlm).transfer(
            &from,
            env.current_contract_address(),
            &amount,
        );
        book.xlm += amount;
        book.shares += minted;
        hold(
            &env,
            &from,
            Self::shares(env.clone(), from.clone()) + minted,
        );
        env.storage().instance().set(&Key::Book, &book);
        minted
    }

    pub fn withdraw(env: Env, from: Address, shares: i128) -> (i128, i128) {
        from.require_auth();
        let config = Self::config(env.clone());
        let mut book = Self::book(env.clone());
        let owned = Self::shares(env.clone(), from.clone());
        if shares <= 0 || shares > owned {
            panic_with_error!(&env, Error::BadAmount);
        }
        let xlm = book.xlm * shares / book.shares;
        let usdc = book.usdc * shares / book.shares;
        book.xlm -= xlm;
        book.usdc -= usdc;
        book.shares -= shares;
        hold(&env, &from, owned - shares);
        env.storage().instance().set(&Key::Book, &book);
        send(&env, &config.xlm, &from, xlm);
        send(&env, &config.usdc, &from, usdc);
        (xlm, usdc)
    }

    pub fn rebalance(env: Env) -> (i128, i128) {
        env.storage().instance().extend_ttl(KEEP, KEEP);
        let config = Self::config(env.clone());
        let mut book = Self::book(env.clone());
        let round = (env.ledger().timestamp() / config.slot).saturating_sub(2);
        if book.traded >= round {
            panic_with_error!(&env, Error::AlreadyTraded);
        }
        let Some(chance) = SignalClient::new(&env, &config.steel).signal(&round) else {
            panic_with_error!(&env, Error::NoSignal);
        };
        let price = price(&env, &config);
        let total = worth(&book, price);
        let target = total * i128::from(chance).clamp(LOW, HIGH) / FULL;
        let cap = total * i128::from(config.cap) / FULL;
        let gap = (target - book.xlm).clamp(-cap, cap);
        let before = (book.xlm, book.usdc);
        if gap <= -DUST {
            let least = -gap * price / UNIT * (FULL - TOLERANCE) / FULL;
            let got = swap(&env, &config, &config.xlm, &config.usdc, -gap, least);
            book.xlm += gap;
            book.usdc += got;
        } else if gap >= DUST {
            let paid = (gap * price / UNIT).min(book.usdc);
            let least = paid * UNIT / price * (FULL - TOLERANCE) / FULL;
            let got = swap(&env, &config, &config.usdc, &config.xlm, paid, least);
            book.usdc -= paid;
            book.xlm += got;
        }
        book.traded = round;
        env.storage().instance().set(&Key::Book, &book);
        let moved = (book.xlm - before.0, book.usdc - before.1);
        let key = Key::Trade(round);
        env.storage().temporary().set(&key, &moved);
        env.storage().temporary().extend_ttl(&key, DAY, DAY);
        moved
    }

    pub fn cover(env: Env, round: u64, price: i128, limit: i128) -> i128 {
        Self::config(env.clone()).steel.require_auth();
        let key = Key::Trade(round);
        let Some((xlm, usdc)) = env.storage().temporary().get::<_, (i128, i128)>(&key) else {
            return 0;
        };
        env.storage().temporary().remove(&key);
        let lost = -(xlm + usdc * UNIT / price);
        let paid = lost.min(limit).max(0);
        let mut book = Self::book(env.clone());
        book.xlm += paid;
        env.storage().instance().set(&Key::Book, &book);
        paid
    }

    pub fn shares(env: Env, owner: Address) -> i128 {
        env.storage()
            .persistent()
            .get(&Key::Shares(owner))
            .unwrap_or(0)
    }

    pub fn book(env: Env) -> Book {
        env.storage().instance().get(&Key::Book).unwrap_or_default()
    }

    pub fn config(env: Env) -> Config {
        env.storage().instance().get(&Key::Config).unwrap()
    }
}

fn hold(env: &Env, owner: &Address, shares: i128) {
    let key = Key::Shares(owner.clone());
    env.storage().persistent().set(&key, &shares);
    env.storage().persistent().extend_ttl(&key, KEEP, KEEP);
}

fn price(env: &Env, config: &Config) -> i128 {
    let asset = Asset::Other(config.asset.clone());
    match OracleClient::new(env, &config.oracle).lastprice(&asset) {
        Some(data) if data.price > 0 && env.ledger().timestamp() <= data.timestamp + STALE => {
            data.price
        }
        _ => panic_with_error!(env, Error::NoPrice),
    }
}

fn worth(book: &Book, price: i128) -> i128 {
    book.xlm + book.usdc * UNIT / price
}

fn send(env: &Env, token: &Address, to: &Address, amount: i128) {
    if amount > 0 {
        token::Client::new(env, token).transfer(&env.current_contract_address(), to, &amount);
    }
}

fn swap(
    env: &Env,
    config: &Config,
    from: &Address,
    to: &Address,
    amount: i128,
    least: i128,
) -> i128 {
    let router = RouterClient::new(env, &config.router);
    let vault = env.current_contract_address();
    let pair = router.router_pair_for(from, to);
    env.authorize_as_current_contract(vec![
        env,
        InvokerContractAuthEntry::Contract(SubContractInvocation {
            context: ContractContext {
                contract: from.clone(),
                fn_name: Symbol::new(env, "transfer"),
                args: (vault.clone(), pair, amount).into_val(env),
            },
            sub_invocations: vec![env],
        }),
    ]);
    let path = vec![env, from.clone(), to.clone()];
    let amounts = router.swap_exact_tokens_for_tokens(
        &amount,
        &least,
        &path,
        &vault,
        &(env.ledger().timestamp() + PATIENCE),
    );
    amounts.get_unchecked(1)
}

#[cfg(test)]
mod test;
