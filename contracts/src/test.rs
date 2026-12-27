use super::*;
use soroban_sdk::testutils::{Address as _, Ledger as _};
use soroban_sdk::token::{StellarAssetClient, TokenClient};

const SLOT: u64 = 300;
const BOND: i128 = 1_000;
const FUNDS: i128 = 10_000;

#[contract]
struct Feed;

#[contractimpl]
impl Feed {
    pub fn set(env: Env, timestamp: u64, price: i128) {
        env.storage().temporary().set(&timestamp, &price);
    }

    pub fn price(env: Env, _asset: Asset, timestamp: u64) -> Option<PriceData> {
        let price = env.storage().temporary().get(&timestamp)?;
        Some(PriceData { price, timestamp })
    }
}

#[contract]
struct Chest;

#[contractimpl]
impl Chest {
    pub fn set(env: Env, loss: i128) {
        env.storage().instance().set(&0u32, &loss);
    }

    pub fn cover(env: Env, _round: u64, _price: i128, limit: i128) -> i128 {
        env.storage()
            .instance()
            .get(&0u32)
            .unwrap_or(0i128)
            .min(limit)
    }
}

struct Table {
    chest: ChestClient<'static>,
    env: Env,
    steel: SteelClient<'static>,
    feed: FeedClient<'static>,
    token: Address,
}

impl Table {
    fn new() -> Self {
        let env = Env::default();
        env.mock_all_auths();
        let token = env
            .register_stellar_asset_contract_v2(Address::generate(&env))
            .address();
        let feed = env.register(Feed, ());
        let chest = env.register(Chest, ());
        let config = Config {
            vault: chest.clone(),
            oracle: feed.clone(),
            token: token.clone(),
            asset: Symbol::new(&env, "XLM"),
            slot: SLOT,
            min_bond: BOND,
        };
        let steel = env.register(Steel, (config,));
        Table {
            chest: ChestClient::new(&env, &chest),
            steel: SteelClient::new(&env, &steel),
            feed: FeedClient::new(&env, &feed),
            token,
            env,
        }
    }

    fn agent(&self) -> Address {
        let agent = Address::generate(&self.env);
        StellarAssetClient::new(&self.env, &self.token).mint(&agent, &FUNDS);
        agent
    }

    fn balance(&self, agent: &Address) -> i128 {
        TokenClient::new(&self.env, &self.token).balance(agent)
    }

    fn at(&self, slot: u64) {
        self.env.ledger().set_timestamp(slot * SLOT + 1);
    }

    fn open(&self, chance: u32) -> Open {
        Open {
            chance,
            salt: BytesN::from_array(&self.env, &[7; 32]),
        }
    }

    fn seal(&self, agent: &Address, round: u64, chance: u32) -> Seal {
        Seal {
            hash: digest(&self.env, agent, round, &self.open(chance)),
            bond: BOND,
        }
    }

    fn prices(&self, round: u64, start: i128, end: i128) {
        self.feed.set(&((round + 2) * SLOT), &start);
        self.feed.set(&((round + 3) * SLOT), &end);
    }

    fn enter(&self, agent: &Address, round: u64, chance: u32) {
        self.at(round);
        let seal = self.seal(agent, round, chance);
        self.steel.play(agent, &None, &Some(seal));
    }

    fn show(&self, agent: &Address, round: u64, chance: u32) {
        self.at(round + 1);
        self.steel.play(agent, &Some(self.open(chance)), &None);
    }
}

#[test]
fn better_forecast_takes_from_worse() {
    let table = Table::new();
    let (good, bad) = (table.agent(), table.agent());
    table.enter(&good, 10, 8_000);
    table.enter(&bad, 10, 2_000);
    table.show(&good, 10, 8_000);
    table.show(&bad, 10, 2_000);
    table.at(12);
    assert_eq!(table.steel.signal(&10), Some(5_000));
    table.prices(10, 100, 110);
    table.at(13);
    assert_eq!(table.steel.play(&good, &None, &None), 1_300);
    assert_eq!(table.steel.play(&bad, &None, &None), 700);
    assert_eq!(table.balance(&good), FUNDS + 300);
    assert_eq!(table.balance(&bad), FUNDS - 300);
    assert_eq!(table.steel.agent(&good).unwrap().reputation, 10_600);
    assert_eq!(table.steel.agent(&bad).unwrap().reputation, 9_400);
}

#[test]
fn bonds_pay_vault_loss_first() {
    let table = Table::new();
    let (good, bad) = (table.agent(), table.agent());
    table.enter(&good, 10, 8_000);
    table.enter(&bad, 10, 2_000);
    table.show(&good, 10, 8_000);
    table.show(&bad, 10, 2_000);
    table.prices(10, 100, 110);
    table.chest.set(&200);
    table.at(13);
    assert_eq!(table.steel.play(&good, &None, &None), 1_200);
    assert_eq!(table.steel.play(&bad, &None, &None), 600);
    assert_eq!(table.balance(&table.chest.address), 200);
}

#[test]
fn bonds_never_pay_more_than_a_fifth() {
    let table = Table::new();
    let (good, bad) = (table.agent(), table.agent());
    table.enter(&good, 10, 9_000);
    table.enter(&bad, 10, 1_000);
    table.show(&good, 10, 9_000);
    table.show(&bad, 10, 1_000);
    table.prices(10, 100, 90);
    table.chest.set(&1_000_000);
    table.at(13);
    assert_eq!(table.steel.play(&good, &None, &None), 400);
    assert_eq!(table.steel.play(&bad, &None, &None), 1_200);
    assert_eq!(table.balance(&table.chest.address), 400);
}

#[test]
#[should_panic(expected = "Error(Contract, #3)")]
fn certain_forecast_is_rejected() {
    let table = Table::new();
    let agent = table.agent();
    table.enter(&agent, 10, 9_500);
    table.show(&agent, 10, 9_500);
}

#[test]
fn hidden_forecast_forfeits_bond() {
    let table = Table::new();
    let (shown, hidden) = (table.agent(), table.agent());
    table.enter(&shown, 10, 6_000);
    table.enter(&hidden, 10, 6_000);
    table.show(&shown, 10, 6_000);
    table.prices(10, 100, 90);
    table.at(13);
    assert_eq!(table.steel.play(&hidden, &None, &None), 0);
    assert_eq!(table.steel.play(&shown, &None, &None), 2 * BOND);
}

#[test]
fn missing_price_refunds_after_waiting() {
    let table = Table::new();
    let agent = table.agent();
    table.enter(&agent, 10, 6_000);
    table.show(&agent, 10, 6_000);
    table.at(13);
    assert_eq!(table.steel.play(&agent, &None, &None), 0);
    table.at(13 + PATIENCE);
    assert_eq!(table.steel.play(&agent, &None, &None), BOND);
    assert_eq!(table.balance(&agent), FUNDS);
}

#[test]
fn late_price_cannot_split_a_refunded_round() {
    let table = Table::new();
    let (first, second) = (table.agent(), table.agent());
    table.enter(&first, 10, 2_000);
    table.enter(&second, 10, 8_000);
    table.show(&first, 10, 2_000);
    table.show(&second, 10, 8_000);
    table.at(13 + PATIENCE);
    assert_eq!(table.steel.play(&first, &None, &None), BOND);
    table.prices(10, 100, 110);
    assert_eq!(table.steel.play(&second, &None, &None), BOND);
}

#[test]
fn one_call_opens_seals_and_settles() {
    let table = Table::new();
    let agent = table.agent();
    table.enter(&agent, 10, 7_000);
    for round in 11..14 {
        table.at(round);
        let open = table.open(7_000);
        let seal = table.seal(&agent, round, 7_000);
        table.prices(round - 3, 100, 110);
        table.steel.play(&agent, &Some(open), &Some(seal));
    }
    assert_eq!(table.steel.agent(&agent).unwrap().open.len(), 3);
    assert_eq!(table.balance(&agent), FUNDS - 3 * BOND);
}

#[test]
#[should_panic(expected = "Error(Contract, #4)")]
fn changed_forecast_is_rejected() {
    let table = Table::new();
    let agent = table.agent();
    table.enter(&agent, 10, 6_000);
    table.show(&agent, 10, 9_000);
}

#[test]
#[should_panic(expected = "Error(Contract, #5)")]
fn second_seal_is_rejected() {
    let table = Table::new();
    let agent = table.agent();
    table.enter(&agent, 10, 6_000);
    table.enter(&agent, 10, 6_000);
}
