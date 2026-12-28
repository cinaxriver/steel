#![no_std]

use soroban_sdk::{Address, Env, contract, contractimpl};

#[contract]
pub struct Rule;

#[contractimpl]
impl Rule {
    pub fn __constructor(env: Env, trader: Address, most: i128) {
        env.storage().instance().set(&0u32, &(trader, most));
    }

    pub fn limit(env: Env, backer: Address, offered: i128) -> i128 {
        let (trader, most): (Address, i128) = env.storage().instance().get(&0u32).unwrap();
        if backer == trader {
            offered.min(most)
        } else {
            0
        }
    }
}

#[cfg(test)]
mod test;
