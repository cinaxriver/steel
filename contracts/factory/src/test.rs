use super::*;
use soroban_sdk::testutils::Address as _;

fn factory(env: &Env) -> FactoryClient<'_> {
    env.mock_all_auths();
    let address = || Address::generate(env);
    let base = Base {
        code: BytesN::from_array(env, &[0; 32]),
        steel: address(),
        oracle: address(),
        router: address(),
        xlm: address(),
        usdc: address(),
        asset: Symbol::new(env, "XLM"),
        slot: 300,
    };
    FactoryClient::new(env, &env.register(Factory, (base,)))
}

#[test]
fn terms_outside_the_limits_are_refused() {
    let env = Env::default();
    let factory = factory(&env);
    let owner = Address::generate(&env);
    let salt = BytesN::from_array(&env, &[1; 32]);
    for (cap, term) in [(0, 3_600), (3_001, 3_600), (2_000, 299), (2_000, 86_401)] {
        assert_eq!(
            factory.try_create(&owner, &salt, &cap, &term, &None),
            Err(Ok(Error::BadTerms.into()))
        );
    }
}

#[test]
fn a_new_factory_lists_nothing() {
    let env = Env::default();
    let factory = factory(&env);
    assert_eq!(factory.count(), 0);
    assert_eq!(factory.vault(&0), None);
}
