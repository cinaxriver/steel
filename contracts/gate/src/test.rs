use super::*;
use soroban_sdk::testutils::{Address as _, Deployer as _, Ledger as _};

#[contract]
struct Table;

#[contractimpl]
impl Table {
    pub fn set(env: Env, round: u64, chance: u32) {
        env.storage().instance().set(&round, &chance);
    }

    pub fn signal(env: Env, round: u64) -> Option<u32> {
        env.storage().instance().get(&round)
    }
}

#[test]
fn open_only_while_the_round_before_last_expects_a_fall() {
    let env = Env::default();
    env.ledger().set_timestamp(10 * 300);
    let table = TableClient::new(&env, &env.register(Table, ()));
    let gate = GateClient::new(&env, &env.register(Gate, (table.address.clone(), 300u64)));
    let trader = Address::generate(&env);
    assert_eq!(gate.limit(&trader, &80), 0);
    for (chance, allowed) in [(4_999, 80), (5_000, 0), (6_000, 0)] {
        table.set(&8, &chance);
        assert_eq!(gate.limit(&trader, &80), allowed);
    }
}

#[test]
fn a_call_keeps_the_rule_alive() {
    let env = Env::default();
    let trader = Address::generate(&env);
    let id = env.register(Gate, (env.register(Table, ()), 300u64));
    env.ledger()
        .set_sequence_number(env.ledger().sequence() + 1_000);
    GateClient::new(&env, &id).limit(&trader, &80);
    assert_eq!(env.deployer().get_contract_instance_ttl(&id), KEEP);
}
