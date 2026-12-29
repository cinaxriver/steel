use super::*;
use soroban_sdk::testutils::{Address as _, Deployer as _, Ledger as _};

#[test]
fn only_the_named_trader_gets_up_to_the_ceiling() {
    let env = Env::default();
    let (trader, stranger) = (Address::generate(&env), Address::generate(&env));
    let rule = RuleClient::new(&env, &env.register(Rule, (trader.clone(), 50i128)));
    assert_eq!(rule.limit(&trader, &80), 50);
    assert_eq!(rule.limit(&trader, &30), 30);
    assert_eq!(rule.limit(&stranger, &80), 0);
}

#[test]
fn a_call_keeps_the_rule_alive() {
    let env = Env::default();
    let trader = Address::generate(&env);
    let id = env.register(Rule, (trader.clone(), 50i128));
    env.ledger()
        .set_sequence_number(env.ledger().sequence() + 1_000);
    RuleClient::new(&env, &id).limit(&trader, &80);
    assert_eq!(env.deployer().get_contract_instance_ttl(&id), KEEP);
}
