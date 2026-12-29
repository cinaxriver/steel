use super::*;
use soroban_sdk::testutils::{Address as _, Deployer as _, Ledger as _};
use soroban_sdk::{contracttype, vec};

#[contracttype]
enum Key {
    Answer,
}

#[contract]
struct Fixed;

#[contractimpl]
impl Fixed {
    pub fn __constructor(env: Env, answer: i128) {
        env.storage().instance().set(&Key::Answer, &answer);
    }

    pub fn limit(env: Env, _backer: Address, _offered: i128) -> i128 {
        env.storage().instance().get(&Key::Answer).unwrap()
    }
}

#[test]
fn every_rule_can_only_shrink_what_the_one_before_left() {
    let env = Env::default();
    let trader = Address::generate(&env);
    for (answers, allowed) in [
        ([50, 70], 50),
        ([70, 50], 50),
        ([i128::MAX, i128::MAX], 80),
        ([60, 0], 0),
        ([-1, 60], 0),
    ] {
        let rules = vec![
            &env,
            env.register(Fixed, (answers[0],)),
            env.register(Fixed, (answers[1],)),
        ];
        let all = ComposeClient::new(&env, &env.register(Compose, (rules,)));
        assert_eq!(all.limit(&trader, &80), allowed);
    }
}

#[test]
fn no_rules_change_nothing() {
    let env = Env::default();
    let trader = Address::generate(&env);
    let all = ComposeClient::new(&env, &env.register(Compose, (Vec::<Address>::new(&env),)));
    assert_eq!(all.limit(&trader, &80), 80);
}

#[test]
fn a_call_keeps_the_rule_alive() {
    let env = Env::default();
    let trader = Address::generate(&env);
    let id = env.register(Compose, (Vec::<Address>::new(&env),));
    env.ledger()
        .set_sequence_number(env.ledger().sequence() + 1_000);
    ComposeClient::new(&env, &id).limit(&trader, &80);
    assert_eq!(env.deployer().get_contract_instance_ttl(&id), KEEP);
}

#[test]
#[should_panic(expected = "Error(Contract, #1)")]
fn a_ninth_rule_is_refused() {
    let env = Env::default();
    let mut rules = Vec::new(&env);
    for _ in 0..9 {
        rules.push_back(Address::generate(&env));
    }
    env.register(Compose, (rules,));
}
