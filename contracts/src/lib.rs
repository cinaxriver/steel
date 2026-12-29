#![no_std]

use soroban_sdk::{
    Address, BytesN, Env, Symbol, Vec, contract, contractclient, contracterror, contractevent,
    contractimpl, contracttype, panic_with_error, token, xdr::ToXdr,
};

const FULL: i128 = 10_000;
const LEAST: u32 = 1_000;
const MOST: u32 = 9_000;
const SQUARE: i128 = FULL * FULL;
const START: i128 = 10_000;
const FLOOR: i128 = 1_000;
const CEILING: i128 = 30_000;
const RATE: i128 = 2_000;
const MAX_BOND: i128 = 1_000_000_000_000;
const PATIENCE: u64 = 12;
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
    fn price(env: Env, asset: Asset, timestamp: u64) -> Option<PriceData>;
}

#[contracttype]
#[derive(Clone)]
pub struct Config {
    pub oracle: Address,
    pub token: Address,
    pub asset: Symbol,
    pub slot: u64,
    pub min_bond: i128,
}

#[contracttype]
#[derive(Clone, Default)]
pub struct Round {
    pub bonded: i128,
    pub revealed: i128,
    pub miss_up: i128,
    pub miss_down: i128,
    pub weight: i128,
    pub weighted: i128,
    pub up: Option<bool>,
}

#[contracttype]
#[derive(Clone)]
pub struct Stake {
    pub seal: BytesN<32>,
    pub bond: i128,
    pub chance: Option<u32>,
}

#[contracttype]
#[derive(Clone)]
pub struct Agent {
    pub reputation: i128,
    pub open: Vec<u64>,
}

#[contracttype]
#[derive(Clone)]
pub struct Open {
    pub chance: u32,
    pub salt: BytesN<32>,
}

#[contracttype]
#[derive(Clone)]
pub struct Seal {
    pub hash: BytesN<32>,
    pub bond: i128,
}

#[contracttype]
enum Key {
    Config,
    Round(u64),
    Agent(Address),
    Stake(u64, Address),
}

#[contractevent]
pub struct Sealed {
    #[topic]
    pub agent: Address,
    pub round: u64,
    pub bond: i128,
}

#[contractevent]
pub struct Revealed {
    #[topic]
    pub agent: Address,
    pub round: u64,
    pub chance: u32,
}

#[contractevent]
pub struct Paid {
    #[topic]
    pub agent: Address,
    pub amount: i128,
    pub reputation: i128,
}

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
pub enum Error {
    BadConfig = 1,
    BadBond = 2,
    BadChance = 3,
    BadOpen = 4,
    AlreadySealed = 5,
}

#[contract]
pub struct Steel;

#[contractimpl]
impl Steel {
    pub fn __constructor(env: Env, config: Config) {
        if config.slot == 0 || config.min_bond <= 0 || config.min_bond > MAX_BOND {
            panic_with_error!(&env, Error::BadConfig);
        }
        env.storage().instance().set(&Key::Config, &config);
    }

    pub fn play(env: Env, agent: Address, open: Option<Open>, seal: Option<Seal>) -> i128 {
        agent.require_auth();
        env.storage().instance().extend_ttl(KEEP, KEEP);
        let config = Self::config(env.clone());
        let now = env.ledger().timestamp() / config.slot;
        let mut player: Agent = load(&env, &Key::Agent(agent.clone())).unwrap_or(Agent {
            reputation: START,
            open: Vec::new(&env),
        });
        if let Some(open) = open {
            reveal(&env, &agent, &player, now - 1, open);
        }
        if let Some(round) = now.checked_sub(3) {
            resolve(&env, &config, round);
        }
        let paid = settle(&env, &config, &agent, &mut player);
        if let Some(seal) = seal {
            commit(&env, &config, &agent, &mut player, now, seal);
        }
        save(&env, &Key::Agent(agent), &player);
        paid
    }

    pub fn signal(env: Env, round: u64) -> Option<u32> {
        let config = Self::config(env.clone());
        let data: Round = load(&env, &Key::Round(round))?;
        let closed = env.ledger().timestamp() >= (round + 2) * config.slot;
        (closed && data.weight > 0).then(|| (data.weighted / data.weight) as u32)
    }

    pub fn round(env: Env, round: u64) -> Option<Round> {
        load(&env, &Key::Round(round))
    }

    pub fn agent(env: Env, agent: Address) -> Option<Agent> {
        load(&env, &Key::Agent(agent))
    }

    pub fn config(env: Env) -> Config {
        env.storage().instance().get(&Key::Config).unwrap()
    }
}

fn load<T: soroban_sdk::TryFromVal<Env, soroban_sdk::Val>>(env: &Env, key: &Key) -> Option<T> {
    env.storage().persistent().get(key)
}

fn save<T: soroban_sdk::IntoVal<Env, soroban_sdk::Val>>(env: &Env, key: &Key, value: &T) {
    env.storage().persistent().set(key, value);
    env.storage().persistent().extend_ttl(key, KEEP, KEEP);
}

pub fn digest(env: &Env, agent: &Address, round: u64, open: &Open) -> BytesN<32> {
    let data = (agent.clone(), round, open.chance, open.salt.clone()).to_xdr(env);
    env.crypto().sha256(&data).to_bytes()
}

fn commit(env: &Env, config: &Config, agent: &Address, player: &mut Agent, now: u64, seal: Seal) {
    if seal.bond < config.min_bond || seal.bond > MAX_BOND {
        panic_with_error!(env, Error::BadBond);
    }
    let key = Key::Stake(now, agent.clone());
    if env.storage().persistent().has(&key) {
        panic_with_error!(env, Error::AlreadySealed);
    }
    token::Client::new(env, &config.token).transfer(
        agent,
        env.current_contract_address(),
        &seal.bond,
    );
    let mut round: Round = load(env, &Key::Round(now)).unwrap_or_default();
    round.bonded += seal.bond;
    save(env, &Key::Round(now), &round);
    let stake = Stake {
        seal: seal.hash,
        bond: seal.bond,
        chance: None,
    };
    save(env, &key, &stake);
    player.open.push_back(now);
    Sealed {
        agent: agent.clone(),
        round: now,
        bond: seal.bond,
    }
    .publish(env);
}

fn reveal(env: &Env, agent: &Address, player: &Agent, number: u64, open: Open) {
    if !(LEAST..=MOST).contains(&open.chance) {
        panic_with_error!(env, Error::BadChance);
    }
    let key = Key::Stake(number, agent.clone());
    let Some(mut stake) = load::<Stake>(env, &key) else {
        panic_with_error!(env, Error::BadOpen);
    };
    if stake.chance.is_some() || digest(env, agent, number, &open) != stake.seal {
        panic_with_error!(env, Error::BadOpen);
    }
    let chance = i128::from(open.chance);
    let weight = stake.bond * player.reputation;
    let mut round: Round = load(env, &Key::Round(number)).unwrap_or_default();
    round.revealed += stake.bond;
    round.miss_up += stake.bond * (FULL - chance) * (FULL - chance);
    round.miss_down += stake.bond * chance * chance;
    round.weight += weight;
    round.weighted += weight * chance;
    save(env, &Key::Round(number), &round);
    stake.chance = Some(open.chance);
    save(env, &key, &stake);
    Revealed {
        agent: agent.clone(),
        round: number,
        chance: open.chance,
    }
    .publish(env);
}

fn resolve(env: &Env, config: &Config, number: u64) -> Option<Round> {
    let mut round: Round = load(env, &Key::Round(number))?;
    if round.up.is_some() {
        return Some(round);
    }
    let start = (number + 2) * config.slot;
    let end = start + config.slot;
    let time = env.ledger().timestamp();
    if time < end || time >= end + PATIENCE * config.slot {
        return Some(round);
    }
    let oracle = OracleClient::new(env, &config.oracle);
    let asset = Asset::Other(config.asset.clone());
    if let (Some(first), Some(last)) = (oracle.price(&asset, &start), oracle.price(&asset, &end)) {
        round.up = Some(last.price > first.price);
        save(env, &Key::Round(number), &round);
    }
    Some(round)
}

fn settle(env: &Env, config: &Config, agent: &Address, player: &mut Agent) -> i128 {
    let now = env.ledger().timestamp() / config.slot;
    let mut waiting = Vec::new(env);
    let mut paid = 0;
    for number in player.open.iter() {
        let key = Key::Stake(number, agent.clone());
        let Some(stake) = load::<Stake>(env, &key) else {
            continue;
        };
        let round = if now >= number + 3 {
            resolve(env, config, number)
        } else {
            None
        };
        match round.and_then(|round| round.up.map(|up| (round, up))) {
            Some((round, up)) => paid += score(&round, up, &stake, player),
            None if now >= number + 3 + PATIENCE => paid += stake.bond,
            None => {
                waiting.push_back(number);
                continue;
            }
        }
        env.storage().persistent().remove(&key);
    }
    player.open = waiting;
    if paid > 0 {
        token::Client::new(env, &config.token).transfer(
            &env.current_contract_address(),
            agent,
            &paid,
        );
        Paid {
            agent: agent.clone(),
            amount: paid,
            reputation: player.reputation,
        }
        .publish(env);
    }
    paid
}

fn score(round: &Round, up: bool, stake: &Stake, player: &mut Agent) -> i128 {
    let Some(chance) = stake.chance else {
        return 0;
    };
    let target = if up { FULL } else { 0 };
    let miss = (target - i128::from(chance)).pow(2);
    let total = if up { round.miss_up } else { round.miss_down };
    let edge = total - miss * round.revealed;
    let base = SQUARE * round.revealed;
    let change = edge * RATE / base;
    player.reputation = (player.reputation + change).clamp(FLOOR, CEILING);
    let forfeit = stake.bond * (round.bonded - round.revealed) / round.revealed;
    stake.bond * (base + edge) / base + forfeit
}

#[cfg(test)]
mod test;
