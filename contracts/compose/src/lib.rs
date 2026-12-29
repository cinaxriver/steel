#![no_std]

use soroban_sdk::{
    Address, Env, Vec, contract, contractclient, contracterror, contractimpl, panic_with_error,
};

const MOST: u32 = 8;
const KEEP: u32 = 30 * 17_280;

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
pub enum Error {
    TooManyRules = 1,
}

#[contractclient(name = "GuardClient")]
pub trait Guard {
    fn limit(env: Env, backer: Address, offered: i128) -> i128;
}

#[contract]
pub struct Compose;

#[contractimpl]
impl Compose {
    pub fn __constructor(env: Env, rules: Vec<Address>) {
        if rules.len() > MOST {
            panic_with_error!(&env, Error::TooManyRules);
        }
        env.storage().instance().set(&0u32, &rules);
        env.storage().instance().extend_ttl(KEEP, KEEP);
    }

    pub fn limit(env: Env, backer: Address, offered: i128) -> i128 {
        env.storage().instance().extend_ttl(KEEP, KEEP);
        let rules: Vec<Address> = env.storage().instance().get(&0u32).unwrap();
        rules.iter().fold(offered, |left, rule| {
            GuardClient::new(&env, &rule)
                .limit(&backer, &left)
                .clamp(0, left)
        })
    }
}

#[cfg(test)]
mod test;
