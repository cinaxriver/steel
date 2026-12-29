#![no_std]

use soroban_sdk::{
    Address, BytesN, ContractExecutable, Env, IntoVal, Symbol, Val, contract, contracterror,
    contractevent, contractimpl, contracttype, panic_with_error,
};

const SHORTEST: u64 = 300;
const LONGEST: u64 = 86_400;
const LARGEST: u32 = 3_000;
const KEEP: u32 = 30 * 17_280;

#[contracttype]
#[derive(Clone)]
pub struct Base {
    pub code: BytesN<32>,
    pub steel: Address,
    pub oracle: Address,
    pub router: Address,
    pub xlm: Address,
    pub usdc: Address,
    pub asset: Symbol,
    pub slot: u64,
}

#[contracttype]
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
enum Key {
    Base,
    Count,
    Vault(u32),
}

#[contractevent]
pub struct Created {
    #[topic]
    pub owner: Address,
    pub vault: Address,
    pub cap: u32,
    pub term: u64,
    pub guard: Option<Address>,
}

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
pub enum Error {
    BadTerms = 1,
}

#[contract]
pub struct Factory;

#[contractimpl]
impl Factory {
    pub fn __constructor(env: Env, base: Base) {
        env.storage().instance().set(&Key::Base, &base);
    }

    pub fn create(
        env: Env,
        owner: Address,
        salt: BytesN<32>,
        cap: u32,
        term: u64,
        guard: Option<Address>,
    ) -> Address {
        owner.require_auth();
        if cap == 0 || cap > LARGEST || !(SHORTEST..=LONGEST).contains(&term) {
            panic_with_error!(&env, Error::BadTerms);
        }
        let base: Base = env.storage().instance().get(&Key::Base).unwrap();
        let config = Config {
            steel: base.steel,
            oracle: base.oracle,
            router: base.router,
            xlm: base.xlm,
            usdc: base.usdc,
            asset: base.asset,
            slot: base.slot,
            term,
            cap,
            guard: guard.clone(),
        };
        let vault = env
            .deployer()
            .with_current_contract(salt)
            .deploy_contract(ContractExecutable::Wasm(base.code), (config,));
        let count = Self::count(env.clone());
        keep(&env, &Key::Vault(count), &vault);
        keep(&env, &Key::Count, &(count + 1));
        env.storage().instance().extend_ttl(KEEP, KEEP);
        Created {
            owner,
            vault: vault.clone(),
            cap,
            term,
            guard,
        }
        .publish(&env);
        vault
    }

    pub fn count(env: Env) -> u32 {
        env.storage().persistent().get(&Key::Count).unwrap_or(0)
    }

    pub fn vault(env: Env, index: u32) -> Option<Address> {
        env.storage().persistent().get(&Key::Vault(index))
    }
}

fn keep<V: IntoVal<Env, Val>>(env: &Env, key: &Key, value: &V) {
    env.storage().persistent().set(key, value);
    env.storage().persistent().extend_ttl(key, KEEP, KEEP);
}

#[cfg(test)]
mod test;
