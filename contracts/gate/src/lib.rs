#![no_std]

use soroban_sdk::{Address, Env, contract, contractclient, contractimpl};

const HALF: u32 = 5_000;
const KEEP: u32 = 30 * 17_280;

#[contractclient(name = "SignalClient")]
pub trait Signal {
    fn signal(env: Env, round: u64) -> Option<u32>;
}

#[contract]
pub struct Gate;

#[contractimpl]
impl Gate {
    pub fn __constructor(env: Env, rounds: Address, slot: u64) {
        env.storage().instance().set(&0u32, &(rounds, slot));
        env.storage().instance().extend_ttl(KEEP, KEEP);
    }

    pub fn limit(env: Env, _backer: Address, offered: i128) -> i128 {
        env.storage().instance().extend_ttl(KEEP, KEEP);
        let (rounds, slot): (Address, u64) = env.storage().instance().get(&0u32).unwrap();
        let before = (env.ledger().timestamp() / slot).saturating_sub(2);
        match SignalClient::new(&env, &rounds).signal(&before) {
            Some(chance) if chance < HALF => offered,
            _ => 0,
        }
    }
}

#[cfg(test)]
mod test;
