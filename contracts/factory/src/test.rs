extern crate std;

use super::*;
use soroban_sdk::testutils::Address as _;
use soroban_sdk::{Bytes, vec};

fn factory(env: &Env) -> FactoryClient<'_> {
    with_code(env, BytesN::from_array(env, &[0; 32]))
}

fn with_code(env: &Env, code: BytesN<32>) -> FactoryClient<'_> {
    env.mock_all_auths();
    let address = || Address::generate(env);
    let base = Base {
        code,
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

#[test]
fn creates_vaults_with_one_rule_and_with_joined_rules() {
    let env = Env::default();
    let path = concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/../target/wasm32v1-none/release/vault.wasm"
    );
    let wasm = std::fs::read(path).expect("run `stellar contract build --package vault` first");
    let code = env
        .deployer()
        .upload_contract_wasm(Bytes::from_slice(&env, &wasm));
    let factory = with_code(&env, code);
    let owner = Address::generate(&env);
    let single = env.register(rule::Rule, (owner.clone(), 50i128));
    let joined = env.register(compose::Compose, (vec![&env, single.clone()],));
    for (index, guard) in [single, joined].into_iter().enumerate() {
        let salt = BytesN::from_array(&env, &[index as u8; 32]);
        let vault = factory.create(&owner, &salt, &2_000, &3_600, &Some(guard.clone()));
        let config: Config = env.invoke_contract(&vault, &Symbol::new(&env, "config"), vec![&env]);
        assert_eq!(config.guard, Some(guard));
        assert_eq!(factory.vault(&(index as u32)), Some(vault));
    }
    assert_eq!(factory.count(), 2);
}
