#![no_std]

use soroban_sdk::{
    Address, Env, IntoVal, Symbol, Vec,
    auth::{ContractContext, InvokerContractAuthEntry, SubContractInvocation},
    contract, contractclient, contracterror, contractevent, contractimpl, contracttype,
    panic_with_error, token, vec,
};

const FULL: i128 = 10_000;
const TOLERANCE: i128 = 300;
const LEVERAGE: i128 = 5;
const START: i128 = 10_000;
const NEWCOMER: i128 = 2_500;
const SHARE: i128 = 8_000;
const UNIT: i128 = 100_000_000_000_000;
const DUST: i128 = 1_000_000;
const SMALLEST: i128 = 10;
const CEILING: i128 = 1_000_000_000;
const PAUSE: u64 = 6;
const STALE: u64 = 900;
const PATIENCE: u64 = 60;
const KEEP: u32 = 30 * 17_280;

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

#[contracttype]
pub struct Agent {
    pub reputation: i128,
    pub open: Vec<u64>,
}

#[contractclient(name = "SignalClient")]
pub trait Signal {
    fn agent(env: Env, agent: Address) -> Option<Agent>;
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

#[contractclient(name = "GuardClient")]
pub trait Guard {
    fn limit(env: Env, backer: Address, offered: i128) -> i128;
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
    pub term: u64,
    pub cap: u32,
    pub guard: Option<Address>,
}

#[contracttype]
#[derive(Clone, Default)]
pub struct Book {
    pub xlm: i128,
    pub shares: i128,
    pub closed: u64,
}

#[contracttype]
#[derive(Clone)]
pub struct Position {
    pub backer: Address,
    pub backing: i128,
    pub sold: i128,
    pub bought: i128,
    pub due: u64,
}

#[contracttype]
enum Key {
    Config,
    Book,
    Position,
    Shares(Address),
}

#[contractevent]
pub struct Deposited {
    #[topic]
    pub from: Address,
    pub amount: i128,
    pub shares: i128,
}

#[contractevent]
pub struct Withdrawn {
    #[topic]
    pub from: Address,
    pub amount: i128,
    pub shares: i128,
}

#[contractevent]
pub struct Opened {
    #[topic]
    pub backer: Address,
    pub backing: i128,
    pub sold: i128,
    pub bought: i128,
}

#[contractevent]
pub struct Closed {
    #[topic]
    pub backer: Address,
    pub back: i128,
    pub owed: i128,
}

#[contractevent]
pub struct Repaid {
    #[topic]
    pub backer: Address,
    pub paid: i128,
}

#[contractevent]
pub struct BoughtOut {
    #[topic]
    pub backer: Address,
    #[topic]
    pub from: Address,
    pub paid: i128,
    pub owed: i128,
}

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
pub enum Error {
    BadConfig = 1,
    BadAmount = 2,
    NoPrice = 3,
    Busy = 5,
    NoPosition = 6,
}

#[contract]
pub struct Vault;

#[contractimpl]
impl Vault {
    pub fn __constructor(env: Env, config: Config) {
        if config.slot == 0 || config.term == 0 || i128::from(config.cap) > FULL {
            panic_with_error!(&env, Error::BadConfig);
        }
        env.storage().instance().set(&Key::Config, &config);
    }

    pub fn deposit(env: Env, from: Address, amount: i128) -> i128 {
        from.require_auth();
        idle(&env);
        let config = Self::config(env.clone());
        let mut book = Self::book(env.clone());
        let minted = if book.shares == 0 {
            amount
        } else {
            amount * book.shares / book.xlm
        };
        if amount <= 0 || minted <= 0 {
            panic_with_error!(&env, Error::BadAmount);
        }
        receive(&env, &config.xlm, &from, amount);
        book.xlm += amount;
        book.shares += minted;
        hold(
            &env,
            &from,
            Self::shares(env.clone(), from.clone()) + minted,
        );
        keep(&env, &book);
        Deposited {
            from,
            amount,
            shares: minted,
        }
        .publish(&env);
        minted
    }

    pub fn withdraw(env: Env, from: Address, shares: i128, least: i128) -> i128 {
        from.require_auth();
        let config = Self::config(env.clone());
        let mut book = Self::book(env.clone());
        let owned = Self::shares(env.clone(), from.clone());
        if shares <= 0 || shares > owned {
            panic_with_error!(&env, Error::BadAmount);
        }
        let value = match Self::position(env.clone()) {
            Some(position) => {
                let cushion = position.backing.min(position.sold / LEVERAGE);
                book.xlm + position.sold - cushion
            }
            None => book.xlm,
        };
        let xlm = value * shares / book.shares;
        if xlm > book.xlm {
            panic_with_error!(&env, Error::Busy);
        }
        if xlm < least {
            panic_with_error!(&env, Error::BadAmount);
        }
        book.xlm -= xlm;
        book.shares -= shares;
        hold(&env, &from, owned - shares);
        keep(&env, &book);
        send(&env, &config.xlm, &from, xlm);
        Withdrawn {
            from,
            amount: xlm,
            shares,
        }
        .publish(&env);
        xlm
    }

    pub fn open(env: Env, backer: Address, backing: i128) -> i128 {
        idle(&env);
        let config = Self::config(env.clone());
        let mut book = Self::book(env.clone());
        let time = env.ledger().timestamp();
        let now = time / config.slot;
        if now <= book.closed + PAUSE {
            panic_with_error!(&env, Error::Busy);
        }
        let limit = book.xlm * i128::from(config.cap) / FULL;
        let sold = (backing * LEVERAGE).min(Self::limit(env.clone(), backer.clone()));
        if backing <= 0 || sold < DUST.max((limit / SMALLEST).min(CEILING)) {
            panic_with_error!(&env, Error::BadAmount);
        }
        backer.require_auth();
        let Some(price) = quote(&env, &config) else {
            panic_with_error!(&env, Error::NoPrice);
        };
        receive(&env, &config.xlm, &backer, backing);
        let least = sold * price / UNIT * (FULL - TOLERANCE) / FULL;
        let bought = swap(&env, &config, &config.xlm, &config.usdc, sold, least);
        book.xlm -= sold;
        let position = Position {
            backer,
            backing,
            sold,
            bought,
            due: time + config.term,
        };
        env.storage().instance().set(&Key::Position, &position);
        keep(&env, &book);
        Opened {
            backer: position.backer,
            backing,
            sold,
            bought,
        }
        .publish(&env);
        sold
    }

    pub fn close(env: Env) -> (i128, i128) {
        let config = Self::config(env.clone());
        let book = Self::book(env.clone());
        let Some(position) = Self::position(env.clone()) else {
            panic_with_error!(&env, Error::NoPosition);
        };
        let time = env.ledger().timestamp();
        let late = time >= position.due + config.term;
        let price = quote(&env, &config);
        let called = price.is_some_and(|price| {
            position.bought * UNIT / price < position.sold - position.backing / 2
        });
        if (time < position.due && !called) || (price.is_none() && !late) {
            position.backer.require_auth();
        }
        let fair = price.map(|price| position.bought * UNIT / price * (FULL - TOLERANCE) / FULL);
        let floor = (position.sold - position.backing).max(0);
        let broke = price.is_some_and(|price| position.bought * UNIT / price < floor);
        let least = match fair {
            Some(fair) if late || broke => fair,
            Some(fair) => fair.max(floor),
            None => floor,
        };
        let back = swap(
            &env,
            &config,
            &config.usdc,
            &config.xlm,
            position.bought,
            least,
        );
        let backer = position.backer.clone();
        let owed = settle(&env, &config, book, position, back);
        Closed { backer, back, owed }.publish(&env);
        (back, owed)
    }

    pub fn buyout(env: Env, from: Address) -> (i128, i128) {
        from.require_auth();
        let config = Self::config(env.clone());
        let book = Self::book(env.clone());
        let Some(position) = Self::position(env.clone()) else {
            panic_with_error!(&env, Error::NoPosition);
        };
        if env.ledger().timestamp() < position.due + 2 * config.term {
            panic_with_error!(&env, Error::Busy);
        }
        let Some(price) = quote(&env, &config) else {
            panic_with_error!(&env, Error::NoPrice);
        };
        let back = position.bought * UNIT / price * (FULL - TOLERANCE) / FULL;
        receive(&env, &config.xlm, &from, back);
        send(&env, &config.usdc, &from, position.bought);
        let backer = position.backer.clone();
        let owed = settle(&env, &config, book, position, back);
        BoughtOut {
            backer,
            from,
            paid: back,
            owed,
        }
        .publish(&env);
        (back, owed)
    }

    pub fn repay(env: Env) -> i128 {
        let config = Self::config(env.clone());
        let mut book = Self::book(env.clone());
        let Some(position) = Self::position(env.clone()) else {
            panic_with_error!(&env, Error::NoPosition);
        };
        position.backer.require_auth();
        let time = env.ledger().timestamp();
        let gain = match quote(&env, &config) {
            Some(price) => (position.bought * UNIT / price - position.sold).max(0),
            None if time >= position.due + config.term => 0,
            None => panic_with_error!(&env, Error::NoPrice),
        };
        let paid = position.sold + gain * (FULL - SHARE) / FULL;
        receive(&env, &config.xlm, &position.backer, paid);
        book.xlm += paid;
        book.closed = time / config.slot;
        env.storage().instance().remove(&Key::Position);
        keep(&env, &book);
        send(&env, &config.usdc, &position.backer, position.bought);
        send(&env, &config.xlm, &position.backer, position.backing);
        Repaid {
            backer: position.backer,
            paid,
        }
        .publish(&env);
        paid
    }

    pub fn limit(env: Env, backer: Address) -> i128 {
        let config = Self::config(env.clone());
        let book = Self::book(env.clone());
        let reputation = SignalClient::new(&env, &config.steel)
            .agent(&backer)
            .map_or(START, |agent| agent.reputation);
        let share = (NEWCOMER + (reputation - START) * 3 / 2).clamp(NEWCOMER, FULL);
        let offered = book.xlm * i128::from(config.cap) / FULL * share / FULL;
        let Some(guard) = config.guard else {
            return offered;
        };
        match GuardClient::new(&env, &guard).try_limit(&backer, &offered) {
            Ok(Ok(allowed)) => allowed.clamp(0, offered),
            _ => 0,
        }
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

    pub fn position(env: Env) -> Option<Position> {
        env.storage().instance().get(&Key::Position)
    }

    pub fn config(env: Env) -> Config {
        env.storage().instance().get(&Key::Config).unwrap()
    }
}

fn settle(env: &Env, config: &Config, mut book: Book, position: Position, back: i128) -> i128 {
    let gain = (back - position.sold).max(0) * SHARE / FULL;
    let owed = if back >= position.sold {
        position.backing + gain
    } else {
        (position.backing - (position.sold - back)).max(0)
    };
    book.xlm += back + position.backing - owed;
    book.closed = env.ledger().timestamp() / config.slot;
    env.storage().instance().remove(&Key::Position);
    keep(env, &book);
    send(env, &config.xlm, &position.backer, owed);
    owed
}

fn idle(env: &Env) {
    if env.storage().instance().has(&Key::Position) {
        panic_with_error!(env, Error::Busy);
    }
}

fn keep(env: &Env, book: &Book) {
    env.storage().instance().set(&Key::Book, book);
    env.storage().instance().extend_ttl(KEEP, KEEP);
}

fn hold(env: &Env, owner: &Address, shares: i128) {
    let key = Key::Shares(owner.clone());
    env.storage().persistent().set(&key, &shares);
    env.storage().persistent().extend_ttl(&key, KEEP, KEEP);
}

fn quote(env: &Env, config: &Config) -> Option<i128> {
    let asset = Asset::Other(config.asset.clone());
    OracleClient::new(env, &config.oracle)
        .lastprice(&asset)
        .filter(|data| data.price > 0 && env.ledger().timestamp() <= data.timestamp + STALE)
        .map(|data| data.price)
}

fn receive(env: &Env, token: &Address, from: &Address, amount: i128) {
    token::Client::new(env, token).transfer(from, env.current_contract_address(), &amount);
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
