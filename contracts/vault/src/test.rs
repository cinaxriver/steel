use super::*;
use soroban_sdk::testutils::{Address as _, Ledger as _};
use soroban_sdk::token::{StellarAssetClient, TokenClient};

const SLOT: u64 = 300;
const PRICE: i128 = UNIT / 10;
const FUNDS: i128 = 100_000_000;

#[contract]
struct Feed;

#[contractimpl]
impl Feed {
    pub fn lastprice(env: Env, _asset: Asset) -> Option<PriceData> {
        Some(PriceData {
            price: PRICE,
            timestamp: env.ledger().timestamp(),
        })
    }
}

#[contract]
struct Table;

#[contractimpl]
impl Table {
    pub fn set(env: Env, chance: u32) {
        env.storage().instance().set(&0u32, &chance);
    }

    pub fn signal(env: Env, _round: u64) -> Option<u32> {
        env.storage().instance().get(&0u32)
    }
}

#[contract]
struct Pool;

#[contractimpl]
impl Pool {
    pub fn __constructor(env: Env, xlm: Address) {
        env.storage().instance().set(&0u32, &xlm);
    }

    pub fn router_pair_for(env: Env, _token_a: Address, _token_b: Address) -> Address {
        env.current_contract_address()
    }

    pub fn swap_exact_tokens_for_tokens(
        env: Env,
        amount_in: i128,
        amount_out_min: i128,
        path: Vec<Address>,
        to: Address,
        deadline: u64,
    ) -> Vec<i128> {
        assert!(deadline > env.ledger().timestamp());
        let xlm: Address = env.storage().instance().get(&0u32).unwrap();
        let from = path.get_unchecked(0);
        let out = if from == xlm {
            amount_in * PRICE / UNIT
        } else {
            amount_in * UNIT / PRICE
        };
        assert!(out >= amount_out_min);
        let pool = env.current_contract_address();
        token::Client::new(&env, &from).transfer(&to, &pool, &amount_in);
        token::Client::new(&env, &path.get_unchecked(1)).transfer(&pool, &to, &out);
        vec![&env, amount_in, out]
    }
}

struct Room {
    env: Env,
    vault: VaultClient<'static>,
    table: TableClient<'static>,
    xlm: Address,
    usdc: Address,
}

impl Room {
    fn new() -> Self {
        let env = Env::default();
        env.mock_all_auths();
        env.ledger().set_timestamp(10 * SLOT);
        let coin = || {
            env.register_stellar_asset_contract_v2(Address::generate(&env))
                .address()
        };
        let (xlm, usdc) = (coin(), coin());
        let pool = env.register(Pool, (xlm.clone(),));
        StellarAssetClient::new(&env, &xlm).mint(&pool, &FUNDS);
        StellarAssetClient::new(&env, &usdc).mint(&pool, &FUNDS);
        let table = env.register(Table, ());
        let config = Config {
            steel: table.clone(),
            oracle: env.register(Feed, ()),
            router: pool,
            xlm: xlm.clone(),
            usdc: usdc.clone(),
            asset: Symbol::new(&env, "XLM"),
            slot: SLOT,
            cap: 2_000,
        };
        let vault = env.register(Vault, (config,));
        Room {
            vault: VaultClient::new(&env, &vault),
            table: TableClient::new(&env, &table),
            xlm,
            usdc,
            env,
        }
    }

    fn saver(&self) -> Address {
        let saver = Address::generate(&self.env);
        StellarAssetClient::new(&self.env, &self.xlm).mint(&saver, &FUNDS);
        saver
    }

    fn balance(&self, token: &Address, owner: &Address) -> i128 {
        TokenClient::new(&self.env, token).balance(owner)
    }

    fn next(&self) {
        let time = self.env.ledger().timestamp();
        self.env.ledger().set_timestamp(time + SLOT);
    }
}

#[test]
fn follows_signal_within_cap() {
    let room = Room::new();
    let saver = room.saver();
    room.vault.deposit(&saver, &FUNDS);
    room.table.set(&1_000);
    assert_eq!(room.vault.rebalance(), (-20_000_000, 2_000_000));
    room.next();
    assert_eq!(room.vault.rebalance(), (-20_000_000, 2_000_000));
    room.next();
    room.table.set(&9_000);
    assert_eq!(room.vault.rebalance(), (15_000_000, -1_500_000));
}

#[test]
fn reports_what_its_trade_lost() {
    let room = Room::new();
    room.vault.deposit(&room.saver(), &FUNDS);
    room.table.set(&1_000);
    room.vault.rebalance();
    assert_eq!(
        room.vault.cover(&8, &(PRICE * 5 / 4), &i128::MAX),
        4_000_000
    );
    assert_eq!(room.vault.book().xlm, 84_000_000);
    assert_eq!(room.vault.cover(&8, &(PRICE * 5 / 4), &i128::MAX), 0);
}

#[test]
fn cover_stops_at_limit_and_skips_gains() {
    let room = Room::new();
    room.vault.deposit(&room.saver(), &FUNDS);
    room.table.set(&1_000);
    room.vault.rebalance();
    room.next();
    room.vault.rebalance();
    assert_eq!(room.vault.cover(&8, &(PRICE * 5 / 4), &1_000), 1_000);
    assert_eq!(room.vault.cover(&9, &(PRICE / 2), &i128::MAX), 0);
}

#[test]
fn withdraws_both_assets_by_share() {
    let room = Room::new();
    let saver = room.saver();
    room.vault.deposit(&saver, &FUNDS);
    room.table.set(&1_000);
    room.vault.rebalance();
    assert_eq!(
        room.vault.withdraw(&saver, &(FUNDS / 2)),
        (40_000_000, 1_000_000)
    );
    assert_eq!(room.balance(&room.xlm, &saver), 40_000_000);
    assert_eq!(room.balance(&room.usdc, &saver), 1_000_000);
}

#[test]
fn later_deposit_counts_usdc_value() {
    let room = Room::new();
    let (first, second) = (room.saver(), room.saver());
    room.vault.deposit(&first, &FUNDS);
    room.table.set(&1_000);
    room.vault.rebalance();
    assert_eq!(room.vault.deposit(&second, &FUNDS), FUNDS);
}

#[test]
#[should_panic(expected = "Error(Contract, #5)")]
fn trades_once_per_round() {
    let room = Room::new();
    room.vault.deposit(&room.saver(), &FUNDS);
    room.table.set(&1_000);
    room.vault.rebalance();
    room.vault.rebalance();
}

#[test]
#[should_panic(expected = "Error(Contract, #4)")]
fn silent_table_means_no_trade() {
    let room = Room::new();
    room.vault.deposit(&room.saver(), &FUNDS);
    room.vault.rebalance();
}
