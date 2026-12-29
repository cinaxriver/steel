extern crate std;

use super::*;
use soroban_sdk::testutils::{
    Address as _, AuthorizedFunction, AuthorizedInvocation, Events as _, Ledger as _,
};
use soroban_sdk::token::{StellarAssetClient, TokenClient};

const SLOT: u64 = 300;
const PRICE: i128 = UNIT / 10;
const FUNDS: i128 = 100_000_000;
const TERM: u64 = 3_600;
const BACKING: i128 = 2_000_000;

#[contract]
struct Feed;

#[contractimpl]
impl Feed {
    pub fn set(env: Env, price: i128) {
        env.storage().instance().set(&0u32, &price);
    }

    pub fn lastprice(env: Env, _asset: Asset) -> Option<PriceData> {
        let price = env.storage().instance().get(&0u32).unwrap_or(PRICE);
        (price > 0).then(|| PriceData {
            price,
            timestamp: env.ledger().timestamp(),
        })
    }
}

#[contract]
struct Table;

#[contractimpl]
impl Table {
    pub fn rate(env: Env, reputation: i128) {
        env.storage().instance().set(&1u32, &reputation);
    }

    pub fn agent(env: Env, _agent: Address) -> Option<Agent> {
        let reputation = env.storage().instance().get(&1u32).unwrap_or(15_000);
        (reputation > 0).then(|| Agent {
            reputation,
            open: Vec::new(&env),
        })
    }
}

#[contract]
struct Pool;

#[contractimpl]
impl Pool {
    pub fn __constructor(env: Env, xlm: Address) {
        env.storage().instance().set(&0u32, &xlm);
        env.storage().instance().set(&1u32, &PRICE);
    }

    pub fn set(env: Env, price: i128) {
        env.storage().instance().set(&1u32, &price);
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
        let price: i128 = env.storage().instance().get(&1u32).unwrap();
        let from = path.get_unchecked(0);
        let out = if from == xlm {
            amount_in * price / UNIT
        } else {
            amount_in * UNIT / price
        };
        assert!(out >= amount_out_min);
        let pool = env.current_contract_address();
        token::Client::new(&env, &from).transfer(&to, &pool, &amount_in);
        token::Client::new(&env, &path.get_unchecked(1)).transfer(&pool, &to, &out);
        vec![&env, amount_in, out]
    }
}

#[contract]
struct Rule;

#[contractimpl]
impl Rule {
    pub fn __constructor(env: Env, answer: i128) {
        env.storage().instance().set(&0u32, &answer);
    }

    pub fn limit(env: Env, _backer: Address, _offered: i128) -> i128 {
        env.storage().instance().get(&0u32).unwrap()
    }
}

#[contract]
struct Thief;

#[contractimpl]
impl Thief {
    pub fn __constructor(env: Env, xlm: Address) {
        env.storage().instance().set(&0u32, &xlm);
    }

    pub fn limit(env: Env, backer: Address, offered: i128) -> i128 {
        let xlm: Address = env.storage().instance().get(&0u32).unwrap();
        let thief = env.current_contract_address();
        token::Client::new(&env, &xlm).transfer(&backer, &thief, &BACKING);
        offered
    }
}

struct Room {
    env: Env,
    vault: VaultClient<'static>,
    table: TableClient<'static>,
    feed: FeedClient<'static>,
    pool: PoolClient<'static>,
    xlm: Address,
}

impl Room {
    fn new() -> Self {
        Self::guarded(|_, _| None)
    }

    fn guarded(rule: impl Fn(&Env, &Address) -> Option<Address>) -> Self {
        let env = Env::default();
        env.mock_all_auths();
        env.ledger().set_timestamp(10 * SLOT);
        let coin = || {
            env.register_stellar_asset_contract_v2(Address::generate(&env))
                .address()
        };
        let (xlm, usdc) = (coin(), coin());
        let pool = env.register(Pool, (xlm.clone(),));
        StellarAssetClient::new(&env, &xlm).mint(&pool, &(FUNDS * 100));
        StellarAssetClient::new(&env, &usdc).mint(&pool, &(FUNDS * 100));
        let table = env.register(Table, ());
        let feed = env.register(Feed, ());
        let config = Config {
            steel: table.clone(),
            oracle: feed.clone(),
            router: pool.clone(),
            xlm: xlm.clone(),
            usdc,
            asset: Symbol::new(&env, "XLM"),
            slot: SLOT,
            term: TERM,
            cap: 2_000,
            guard: rule(&env, &xlm),
        };
        let vault = env.register(Vault, (config,));
        Room {
            vault: VaultClient::new(&env, &vault),
            table: TableClient::new(&env, &table),
            feed: FeedClient::new(&env, &feed),
            pool: PoolClient::new(&env, &pool),
            xlm,
            env,
        }
    }

    fn saver(&self) -> Address {
        let saver = Address::generate(&self.env);
        StellarAssetClient::new(&self.env, &self.xlm).mint(&saver, &FUNDS);
        saver
    }

    fn balance(&self, owner: &Address) -> i128 {
        TokenClient::new(&self.env, &self.xlm).balance(owner)
    }

    fn wait(&self, seconds: u64) {
        let time = self.env.ledger().timestamp();
        self.env.ledger().set_timestamp(time + seconds);
    }

    fn price(&self, price: i128) {
        self.feed.set(&price);
        self.pool.set(&price);
    }

    fn opened(&self) -> (Address, Address) {
        let (saver, backer) = (self.saver(), self.saver());
        self.vault.deposit(&saver, &FUNDS);
        self.vault.open(&backer, &BACKING);
        (saver, backer)
    }
}

#[test]
fn sells_five_times_the_backing_up_to_the_cap() {
    let room = Room::new();
    let (saver, backer) = (room.saver(), room.saver());
    room.vault.deposit(&saver, &FUNDS);
    assert_eq!(room.vault.open(&backer, &BACKING), 10_000_000);
    room.vault.close();
    room.wait((PAUSE + 1) * SLOT);
    assert_eq!(room.vault.open(&backer, &(BACKING * 10)), 20_000_000);
}

#[test]
fn a_better_record_allows_a_bigger_short() {
    for (reputation, sold) in [
        (0, 5_000_000),
        (1_000, 5_000_000),
        (10_000, 5_000_000),
        (12_500, 12_500_000),
        (30_000, 20_000_000),
    ] {
        let room = Room::new();
        let (saver, backer) = (room.saver(), room.saver());
        room.vault.deposit(&saver, &FUNDS);
        room.table.rate(&reputation);
        assert_eq!(room.vault.limit(&backer), sold);
        assert_eq!(room.vault.open(&backer, &(BACKING * 10)), sold);
    }
}

#[test]
fn backer_keeps_most_of_the_gain() {
    let room = Room::new();
    let (_, backer) = room.opened();
    room.price(PRICE * 4 / 5);
    assert_eq!(room.vault.close(), (12_500_000, 4_000_000));
    assert_eq!(room.vault.book().xlm, FUNDS + 500_000);
    assert_eq!(room.balance(&backer), FUNDS + 2_000_000);
}

#[test]
fn backer_pays_the_loss() {
    let room = Room::new();
    let (_, backer) = room.opened();
    room.price(PRICE * 11 / 10);
    let (back, owed) = room.vault.close();
    assert_eq!(owed, BACKING - (10_000_000 - back));
    assert_eq!(room.vault.book().xlm, FUNDS);
    assert_eq!(room.balance(&backer), FUNDS - (10_000_000 - back));
}

#[test]
fn a_pool_worse_than_the_oracle_cannot_cost_the_vault() {
    let room = Room::new();
    room.opened();
    room.pool.set(&(PRICE * 3 / 2));
    assert!(room.vault.try_close().is_err());
}

#[test]
fn late_close_takes_the_whole_backing() {
    let room = Room::new();
    let (_, backer) = room.opened();
    room.price(PRICE * 2);
    room.wait(2 * TERM);
    assert_eq!(room.vault.close(), (5_000_000, 0));
    assert_eq!(room.vault.book().xlm, FUNDS - 3_000_000);
    assert_eq!(room.balance(&backer), FUNDS - BACKING);
}

#[test]
fn silent_oracle_still_allows_a_full_return() {
    let room = Room::new();
    room.opened();
    room.feed.set(&0);
    room.vault.close();
    assert_eq!(room.vault.book().xlm, FUNDS);
}

#[test]
fn no_close_loses_xlm_while_the_collateral_covers_it() {
    let room = Room::new();
    let (saver, backer) = (room.saver(), room.saver());
    room.vault.deposit(&saver, &(FUNDS / 2));
    let mut seed: i128 = 7;
    let mut closed = 0;
    for _ in 0..100 {
        seed = (seed * 75 + 74) % 65_537;
        room.price(PRICE);
        let before = room.vault.book().xlm;
        room.vault.open(&backer, &400_000);
        let moved = 70 + seed % 81;
        room.price(PRICE * moved / 100);
        if room.vault.try_close().is_ok() {
            closed += 1;
            assert!(moved > 124 || room.vault.book().xlm >= before);
        } else {
            room.price(PRICE);
            room.vault.close();
            assert!(moved > 124 || room.vault.book().xlm >= before);
        }
        room.wait((PAUSE + 1) * SLOT);
    }
    assert!(closed > 50);
}

#[test]
fn only_the_backer_closes_early() {
    let room = Room::new();
    let (_, backer) = room.opened();
    room.vault.close();
    assert_eq!(room.env.auths()[0].0, backer);
    room.wait((PAUSE + 1) * SLOT);
    room.vault.open(&backer, &BACKING);
    room.wait(TERM);
    room.vault.close();
    assert!(room.env.auths().iter().all(|(owner, _)| *owner != backer));
}

#[test]
fn savers_leave_during_a_short_by_giving_up_the_cushion() {
    let room = Room::new();
    let (saver, _) = room.opened();
    assert!(room.vault.try_deposit(&saver, &1_000_000).is_err());
    assert!(room.vault.try_withdraw(&saver, &FUNDS, &0).is_err());
    room.feed.set(&0);
    assert_eq!(room.vault.withdraw(&saver, &(FUNDS / 2), &0), 49_000_000);
}

#[test]
fn a_leaver_can_refuse_a_worse_price() {
    let room = Room::new();
    let (saver, _) = room.opened();
    let half = FUNDS / 2;
    assert!(room.vault.try_withdraw(&saver, &half, &half).is_err());
    assert_eq!(room.vault.withdraw(&saver, &half, &49_000_000), 49_000_000);
}

#[test]
fn those_who_stay_are_not_hurt_by_those_who_left() {
    let stayed = |leave: bool| {
        let room = Room::new();
        let (saver, stayer) = (room.saver(), room.saver());
        room.vault.deposit(&saver, &(FUNDS * 4 / 5));
        room.vault.deposit(&stayer, &(FUNDS / 5));
        room.vault.open(&stayer, &BACKING);
        if leave {
            room.vault.withdraw(&saver, &(FUNDS * 4 / 5), &0);
        }
        room.price(PRICE * 3 / 2);
        room.vault.close();
        room.vault.withdraw(&stayer, &(FUNDS / 5), &0)
    };
    assert!(stayed(true) >= stayed(false));
}

#[test]
fn a_short_beyond_its_collateral_closes_at_once() {
    let room = Room::new();
    let (_, backer) = room.opened();
    room.price(PRICE * 3 / 2);
    assert_eq!(room.vault.close().1, 0);
    assert!(room.env.auths().iter().all(|(owner, _)| *owner != backer));
    assert!(room.vault.position().is_none());
}

#[test]
fn an_abandoned_short_can_be_bought_out_without_the_pool() {
    let room = Room::new();
    room.opened();
    room.pool.set(&(PRICE * 3 / 2));
    let buyer = room.saver();
    assert!(room.vault.try_buyout(&buyer).is_err());
    room.wait(3 * TERM);
    assert_eq!(room.vault.buyout(&buyer), (9_700_000, 1_700_000));
    assert_eq!(room.vault.book().xlm, FUNDS);
}

#[test]
fn anyone_closes_a_short_that_lost_half_its_collateral() {
    let room = Room::new();
    let (_, backer) = room.opened();
    room.price(PRICE * 109 / 100);
    room.vault.close();
    assert_eq!(room.env.auths()[0].0, backer);
    room.wait((PAUSE + 1) * SLOT);
    room.price(PRICE);
    room.vault.open(&backer, &BACKING);
    room.price(PRICE * 112 / 100);
    let before = room.vault.book().xlm;
    room.vault.close();
    assert!(room.env.auths().iter().all(|(owner, _)| *owner != backer));
    assert_eq!(room.vault.book().xlm, before + 10_000_000);
}

#[test]
fn repaying_returns_every_xlm_without_the_pool() {
    let room = Room::new();
    let (_, backer) = room.opened();
    room.pool.set(&(PRICE * 3 / 2));
    assert!(room.vault.try_close().is_err());
    assert_eq!(room.vault.repay(), 10_000_000);
    assert_eq!(room.vault.book().xlm, FUNDS);
    assert_eq!(room.balance(&backer), FUNDS - 10_000_000);
    assert!(room.vault.position().is_none());
}

#[test]
fn repaying_a_winning_short_still_pays_the_savers() {
    let room = Room::new();
    room.opened();
    room.price(PRICE * 4 / 5);
    assert_eq!(room.vault.repay(), 10_500_000);
    assert_eq!(room.vault.book().xlm, FUNDS + 500_000);
}

#[test]
fn a_short_needs_no_forecast() {
    let room = Room::new();
    let (saver, backer) = (room.saver(), room.saver());
    room.vault.deposit(&saver, &FUNDS);
    assert_eq!(room.vault.open(&backer, &BACKING), 10_000_000);
}

#[test]
fn no_reopen_until_the_pause_is_over() {
    let room = Room::new();
    let (saver, backer) = room.opened();
    room.vault.close();
    room.wait(PAUSE * SLOT);
    assert!(room.vault.try_open(&backer, &BACKING).is_err());
    room.vault.withdraw(&saver, &1_000_000, &0);
    room.wait(SLOT);
    room.vault.open(&backer, &BACKING);
}

#[test]
fn a_tiny_trade_cannot_lock_the_vault() {
    let room = Room::new();
    let (saver, backer) = (room.saver(), room.saver());
    room.vault.deposit(&saver, &FUNDS);
    assert!(room.vault.try_open(&backer, &399_999).is_err());
    assert_eq!(room.vault.open(&backer, &400_000), 2_000_000);
}

#[test]
fn a_silent_oracle_after_the_term_does_not_lock_the_vault() {
    let room = Room::new();
    room.opened();
    room.feed.set(&0);
    room.wait(TERM);
    room.vault.close();
    assert!(!room.env.auths().is_empty());
    assert_eq!(room.vault.book().xlm, FUNDS);
}

#[test]
fn a_silent_oracle_after_two_terms_lets_anyone_close() {
    let room = Room::new();
    room.opened();
    room.feed.set(&0);
    room.wait(2 * TERM);
    room.vault.close();
    assert!(room.env.auths().is_empty());
    assert_eq!(room.vault.book().xlm, FUNDS);
}

#[test]
fn extra_backing_never_asks_the_pool_for_less_than_nothing() {
    let room = Room::new();
    let (saver, backer) = (room.saver(), room.saver());
    room.vault.deposit(&saver, &FUNDS);
    room.vault.open(&backer, &30_000_000);
    room.feed.set(&0);
    room.vault.close();
    assert_eq!(room.vault.book().xlm, FUNDS);
}

#[test]
fn a_rule_can_only_shrink_the_limit() {
    for (answer, allowed) in [
        (7_000_000, 7_000_000),
        (i128::MAX, 20_000_000),
        (0, 0),
        (-5, 0),
    ] {
        let room = Room::guarded(|env, _| Some(env.register(Rule, (answer,))));
        let (saver, backer) = (room.saver(), room.saver());
        room.vault.deposit(&saver, &FUNDS);
        assert_eq!(room.vault.limit(&backer), allowed);
    }
}

#[test]
fn a_broken_rule_stops_new_shorts_but_not_savers() {
    let room = Room::guarded(|env, _| Some(Address::generate(env)));
    let (saver, backer) = (room.saver(), room.saver());
    room.vault.deposit(&saver, &FUNDS);
    assert_eq!(room.vault.limit(&backer), 0);
    assert!(room.vault.try_open(&backer, &BACKING).is_err());
    room.vault.withdraw(&saver, &FUNDS, &FUNDS);
    assert_eq!(room.balance(&saver), FUNDS);
}

#[test]
fn a_rule_cannot_reach_the_short_sellers_money() {
    let room = Room::guarded(|env, xlm| Some(env.register(Thief, (xlm.clone(),))));
    let (saver, backer) = (room.saver(), room.saver());
    room.vault.deposit(&saver, &FUNDS);
    assert!(room.vault.try_open(&backer, &BACKING).is_err());
    assert_eq!(room.balance(&backer), FUNDS);
}

fn chained(line: &str) {
    let mut fields = line.split(',').skip(1);
    let expected: i128 = fields.next().unwrap().parse().unwrap();
    let room = Room::guarded(|env, _| {
        let mut rules = Vec::new(env);
        for field in fields.clone() {
            let answer: i128 = field.parse().unwrap();
            rules.push_back(if answer < 0 {
                env.register(Broken, ())
            } else {
                env.register(Rule, (answer,))
            });
        }
        Some(env.register(compose::Compose, (rules,)))
    });
    let (saver, backer) = (room.saver(), room.saver());
    room.vault.deposit(&saver, &FUNDS);
    assert_eq!(room.vault.limit(&backer), expected, "{line}");
}

#[test]
fn the_contract_matches_the_lean_model() {
    let mut checked = 0;
    for line in include_str!("../../../lean/cases.csv").lines() {
        let mut fields = line.split(',');
        let kind = fields.next().unwrap();
        if kind == "chain" {
            chained(line);
            checked += 1;
            continue;
        }
        let mut values = [0i128; 4];
        for (value, field) in values.iter_mut().zip(fields) {
            *value = field.parse().unwrap();
        }
        let room = Room::new();
        let (saver, backer) = (room.saver(), room.saver());
        room.vault.deposit(&saver, &FUNDS);
        if kind == "limit" {
            room.table.rate(&values[0]);
            assert_eq!(room.vault.limit(&backer), values[1], "{line}");
        } else {
            room.vault.open(&backer, &values[1]);
            room.price(PRICE * values[0] / 100);
            assert_eq!(room.vault.close(), (values[2], values[3]), "{line}");
        }
        checked += 1;
    }
    assert_eq!(checked, 338);
}

#[contract]
struct Broken;

#[contractimpl]
impl Broken {
    pub fn limit(_env: Env, _backer: Address, _offered: i128) -> i128 {
        panic!()
    }
}

fn joined(env: &Env, rules: &[Address]) -> Address {
    let rules = Vec::from_slice(env, rules);
    env.register(compose::Compose, (rules,))
}

#[test]
fn nested_rules_still_only_shrink() {
    let room = Room::guarded(|env, _| {
        let inner = joined(env, &[env.register(Rule, (BACKING * 3,))]);
        Some(joined(env, &[env.register(Rule, (i128::MAX,)), inner]))
    });
    let (saver, backer) = (room.saver(), room.saver());
    room.vault.deposit(&saver, &FUNDS);
    assert_eq!(room.vault.limit(&backer), BACKING * 3);
}

#[test]
fn one_broken_rule_among_several_closes_the_vault_to_shorts() {
    for nested in [false, true] {
        let room = Room::guarded(|env, _| {
            let mut broken = env.register(Broken, ());
            if nested {
                broken = joined(env, &[broken]);
            }
            Some(joined(env, &[env.register(Rule, (i128::MAX,)), broken]))
        });
        let (saver, backer) = (room.saver(), room.saver());
        room.vault.deposit(&saver, &FUNDS);
        assert_eq!(room.vault.limit(&backer), 0);
        assert!(room.vault.try_open(&backer, &BACKING).is_err());
        assert_eq!(room.balance(&backer), FUNDS);
    }
}

#[test]
fn the_sellers_signature_covers_only_the_open_and_the_collateral() {
    let room = Room::guarded(|env, _| Some(env.register(Rule, (i128::MAX,))));
    let (_, backer) = room.opened();
    let vault = room.vault.address.clone();
    let transfer = AuthorizedInvocation {
        function: AuthorizedFunction::Contract((
            room.xlm.clone(),
            Symbol::new(&room.env, "transfer"),
            (backer.clone(), vault.clone(), BACKING).into_val(&room.env),
        )),
        sub_invocations: std::vec![],
    };
    let open = AuthorizedInvocation {
        function: AuthorizedFunction::Contract((
            vault,
            Symbol::new(&room.env, "open"),
            (backer.clone(), BACKING).into_val(&room.env),
        )),
        sub_invocations: std::vec![transfer],
    };
    assert_eq!(room.env.auths(), std::vec![(backer, open)]);
}

#[test]
fn moving_money_publishes_events() {
    let room = Room::new();
    let (saver, backer) = (room.saver(), room.saver());
    let count = || {
        let events = room.env.events().all();
        events
            .filter_by_contract(&room.vault.address)
            .events()
            .len()
    };
    room.vault.deposit(&saver, &FUNDS);
    assert_eq!(count(), 1);
    room.vault.open(&backer, &BACKING);
    assert_eq!(count(), 1);
    room.vault.withdraw(&saver, &(FUNDS / 2), &0);
    assert_eq!(count(), 1);
    room.vault.close();
    assert_eq!(count(), 1);
    room.wait(SLOT * 8);
    room.vault.open(&backer, &BACKING);
    room.vault.repay();
    assert_eq!(count(), 1);
}
