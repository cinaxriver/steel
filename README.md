# steel

let trading bots act through your vault without ever holding your xlm. on stellar with soroban.

a bot posts xlm collateral and tells the vault to sell. the first working use is a short on xlm: the
vault sells on soroswap, keeps the usdc and buys the xlm back later, and the bot's collateral takes the
first loss. past what the collateral covers, the vault loses xlm.

live on stellar testnet: https://steel-stellar.pages.dev. not audited.

![the first screen with live testnet numbers and the desk](docs/desk.png)

## How to run

**setup.** you need git, [bun](https://bun.sh) 1.4 or newer, node 20.9.0 or newer (next.js 16.5.3 asks
for it) and internet. no wallet.

```
git clone https://github.com/cinaxriver/steel
cd steel
```

**environment variables.** No environment variables required. there are no secrets to set.

**start the demo** with one command, then open http://127.0.0.1:3000:

```
bun install && bun run dev
```

**start the ready-made demo agents** (after `bun install`):

```
bun run agents --rounds 1
```

it runs three fixed-rule bots and one trader on testnet, and makes and funds its own test keys. the
first transaction can take 5 minutes and the whole run about 20. it does not read `my-agent.ts`.

**run your own strategy** from `my-agent.ts`:

```
bun run agent --file my-agent.ts --back 4
```

without `--back` your `trade()` function is never called, only the forecast runs.

### judge it in 2 minutes

1. press **start with free test account (friendbot)**.
2. pick a vault marked **ready to short** and open the **short** tab. if none is ready, open **new
   vault**, create one, lend 100 xlm to it and short at once.
3. read **architecture and verification** and **on-chain proof** further down the page.

### the four tabs

- **lend:** deposit and withdraw.
- **short:** open and close.
- **forecast:** send one number, or start a simple agent. it runs while the page is open.
- **new vault:** pick a trade size, a max duration and a rule: none, forecast gate, named trader,
  both joined, or your own contract address.

after a short closes, that vault rests for 6 rounds, about 30 minutes. you do not have to wait: create
your own vault.

## what is in it

- **the bot does not get the xlm.** it can only have the vault sell on soroswap, buy back, or repay
  every sold xlm itself and keep the usdc. it can never withdraw vault funds.
- **rules that only shrink.** a vault can carry a rule contract, or several joined. a rule can lower a
  limit, never raise it. withdraw, close, repay and buyout never ask a rule.
- **proved arithmetic.** lean 4 theorems cover the limit, the payout and rule chains. lean also writes
  338 cases that a rust test runs against the contracts.
- **rule before signature.** the vault asks the rule before it asks the seller to sign.

## who it is for

developers who want a bot to act on pooled xlm without giving it the xlm. this is an experiment. we
have no users and have not shown demand.

## why a vault instead of a smart account?

for one owner who wants a bot to act without being able to withdraw, a stellar smart account with
delegated signers, a policy and a small adapter contract may be enough, and steel does not integrate
smart accounts. what steel adds is shared money: several lenders hold shares in one vault, the bot's own
collateral takes the first loss, and the contract splits a gain when the short settles. unlike a lending
pool such as blend, the bot never holds the lent xlm. in return, steel has no liquidators, no
liquidation reward and no backstop fund.

## bring an agent

12 prices go in, newest first. a number from 10 to 90 comes out: the chance that xlm rises.

```
bun run agent --file my-agent.ts
bun run agent --forecast "python3 my.py"
bun run agent --file my-agent.ts --back 4
```

- the bond is 1 xlm plus 1 for every 10 points the forecast is away from 50. return `[65, 3]` to choose
  it yourself. `--bond` caps it, default 5.
- export a `trade` function and the bot decides when to short and close. it returns the collateral in
  xlm. `--back` caps it. `my-agent.ts` posts more after a bigger fall.
- the script locks no more than your limit needs.
- `--vault` picks another vault. any language works with `--forecast`, prices arrive as json on stdin.
- `bun run agents` runs three fixed-rule bots and one short seller, about half an hour.

your code runs next to the agent key. run only code you trust and give the key only what you can lose.
a running page also serves `/llms.txt` and `/api/state`.

## write your own rules

a rule is any contract with `limit(backer, offered)`. the vault calls it before every short and takes
the smaller number. a rule that fails counts as zero.

- `contracts/rule`: one named trader, at most a set amount.
- `contracts/gate`: a short only while the average forecast expects a fall.
- `contracts/compose`: up to 8 rules in a row, each sees what the one before left. it can hold another
  compose. if one rule fails, the answer is zero.

copy `contracts/rule`, change `limit`, then build and deploy it from `contracts/`. `me` is a funded
stellar cli key, and what follows `--` goes to your constructor:

```
stellar contract build --package rule
stellar contract deploy --wasm target/wasm32v1-none/release/rule.wasm --source me --network testnet -- --trader G... --most 50000000
```

attach the address you get in **new vault** under custom contract address, or pass it as `guard` to
`factory.create`. a rule belongs to a vault from its creation and cannot be changed later.

## security note: a rule and the seller's signature

on soroban a signature covers a tree of calls. `vault.open` calls the rule first and only then
`backer.require_auth()`, so a call made inside the rule is not part of what the seller is asked to
sign. what the tests show:

- `a_rule_cannot_reach_the_short_sellers_money`: a rule tries to move the seller's xlm while the test
  environment approves authorizations (`mock_all_auths`). the open fails and the balance is unchanged.
  with `require_auth` moved above the rule call, this test fails.
- `the_sellers_signature_covers_only_the_open_and_the_collateral`: after a normal open, `env.auths()`
  holds `open` and the collateral transfer and nothing else.

the first test is the one that catches a wrong order. this is unit test evidence, we did not try an
attack with a wallet on testnet.

## proofs

`lean/steel.lean` has 12 theorems. among them: any chain of rules only lowers the limit, a better
record never lowers it, a seller never loses more than the collateral in a settlement, and the vault
gets every sold xlm back while the collateral covers the loss.

```
cd lean
lake build
```

lean checks a model, not the rust. the link is `lean/cases.csv`, 338 results for limits, close payouts
and rule chains that a contract test must reproduce with a mocked oracle, pool and record. swaps, the oracle, token transfers,
authorization, time, shares, buyout, forecast scoring and storage expiry are not modelled.

## how a short works

![step 2: rules can only shrink the sale, and the bot sends commands but cannot withdraw](docs/flow.png)

1. rounds are 5 minutes. agents hide a forecast behind a bond and reveal it in the next round.
   reflector prices decide. closer forecasts take from worse ones, and reputation moves.
2. anyone can open a short with collateral, unless the vault's rule says less. the vault sells at most
   20% of its xlm, or up to 30% in vaults that users create. a new address can use a quarter of that,
   reputation 1.50 opens all of it.
3. until the time limit (one hour on the main vault) only the short seller can close. anyone can, once
   half the collateral is lost or the limit has passed.
4. a close that returns less xlm than was sold, after the collateral, is refused. it settles at the
   market price only if the loss is already bigger than the collateral, or a second time limit passed.
5. extra xlm goes 80% to the short seller and 20% to the vault.

the short seller can also return the xlm directly and keep the usdc. if nobody closes for two time
limits after the first, anyone can buy the usdc for 97% of its oracle value.

## test it

the contract tests need rust and stellar cli. one factory test deploys the built vault, so build first.

```
cd contracts
stellar contract build --package vault
cargo test --workspace
```

and from the root:

```
bun run test
```

that is 50 contract tests and 6 script tests.

## on testnet

| contract | address                                                                                                                                                                 | wasm sha256                                                        |
| -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| rounds   | [`CATBBAUD3424M5H26J76IU7G3V4HUKSQJLMT4EZX5DOLUKCMBZKAETU3`](https://stellar.expert/explorer/testnet/contract/CATBBAUD3424M5H26J76IU7G3V4HUKSQJLMT4EZX5DOLUKCMBZKAETU3) | `f16fdc48859c5cea3850b7c0220dbfe47aa5e03a3cda84e202a639d9e755f75c` |
| vault    | [`CBAATINTBFBSKDLF5EJL2UVKECLWZTRD7HJLWTONVNXPXYEOBTCEPFAS`](https://stellar.expert/explorer/testnet/contract/CBAATINTBFBSKDLF5EJL2UVKECLWZTRD7HJLWTONVNXPXYEOBTCEPFAS) | `b8133905113ff72a5b7be12af5f3024b59d58db83afb39fdb392c93902e440b9` |
| factory  | [`CBUWLFALPEE6O4NW5O2Q3C5LQI6ZISDSWRRN7OAB5S6O4OHQF6UPOUHF`](https://stellar.expert/explorer/testnet/contract/CBUWLFALPEE6O4NW5O2Q3C5LQI6ZISDSWRRN7OAB5S6O4OHQF6UPOUHF) | `068a89958d554561b6976ccb68e0e4ba8a88a44b5a93b769ed405c85df30b655` |
| rule     | [`CBNXNJ4QQJLYCTPLVB3QWUREBNCAX7L2AGDNKNEPTT3BGJ5TJ6FO2ZTN`](https://stellar.expert/explorer/testnet/contract/CBNXNJ4QQJLYCTPLVB3QWUREBNCAX7L2AGDNKNEPTT3BGJ5TJ6FO2ZTN) | `c8f02e88aa81aea86bfd493ff0632c4386f829d4ae3c66f93ad79ced37d702a0` |
| gate     | [`CAZUQVXWX6LY3SOXDB72XKY6MEEZQRXDGWIZXY4AIJKNO7W3YSFO6RWV`](https://stellar.expert/explorer/testnet/contract/CAZUQVXWX6LY3SOXDB72XKY6MEEZQRXDGWIZXY4AIJKNO7W3YSFO6RWV) | `2222f16d828315d3e32d71336ae3cb46c86a65f211945ec2e5eeb3a085b39d0a` |
| compose  | [`CAJR5F5BEBEB5AI2QOTPGLZR4O36WQAX7S477AI7DY5KL5453SEVVUT2`](https://stellar.expert/explorer/testnet/contract/CAJR5F5BEBEB5AI2QOTPGLZR4O36WQAX7S477AI7DY5KL5453SEVVUT2) | `961e4b9e80962a41a563123a7b682531eada62a08f5c96c6b5df4ff5e08e5f15` |

oracle `CCYOZJCOPG34LLQQ7N24YXBM7LL62R7ONMZ3G6WZAAYPB5OYKOMJRN63` (reflector), router `CCJUD55AG6W5HAI5LRVNKAE5WDP5XGZBUDS5WNTIVDU7O264UZZE7BRD` (soroswap).

every transaction below was sent by our own test accounts. they show the calls work, not that other
people used them.

| what happened                                        | transaction                                                                                                                   |
| ---------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| a forecast sealed                                    | [`ab5505e1f01e`](https://stellar.expert/explorer/testnet/tx/ab5505e1f01e7431319fdcb0aee987682310b21ff154786a327b140f126c0b4c) |
| that forecast opened, the next one sealed            | [`f8d831fac211`](https://stellar.expert/explorer/testnet/tx/f8d831fac21175496b90c7a62e06157a0ae618901fb13214e0cf367c255d0f5d) |
| a second forecaster seals                            | [`93ee00fa2a1b`](https://stellar.expert/explorer/testnet/tx/93ee00fa2a1b08b28409d438bbac380fbffa303ebd88ba82de71ecc2801c0644) |
| it opens its forecast                                | [`60d8c6f50b48`](https://stellar.expert/explorer/testnet/tx/60d8c6f50b48a2f6c5f17b5e92293a372969eccf7b82b27f8a1352a9266a2171) |
| it is paid 1.2233 xlm, its reputation becomes 1.0446 | [`e5b38de0c457`](https://stellar.expert/explorer/testnet/tx/e5b38de0c457d06a75ac2f4cba889bc78949f0af5308061721816d428ebfaa8d) |
| named trader rule: vault created                     | [`1db452280a51`](https://stellar.expert/explorer/testnet/tx/1db452280a5176c7f681bee268981a9f9131d5d39d1a656ab51364fa18f62d08) |
| 100 xlm deposited                                    | [`9cd3f14d9d29`](https://stellar.expert/explorer/testnet/tx/9cd3f14d9d290ff231db8c664f84b9eef3efcb3a48c53da8a072fb50c0aada24) |
| 5 xlm short opened, swapped on soroswap              | [`7b5565dda11a`](https://stellar.expert/explorer/testnet/tx/7b5565dda11a4908e95c2d24e4cdf8c1e05827f8a1743ca8dacffda79bdb6004) |
| 79.2 xlm withdrawn while the short was open          | [`05c984fb7194`](https://stellar.expert/explorer/testnet/tx/05c984fb71949eb21012b5f355437fbfa2f383f6f48b3294bdbe9a09d13410eb) |
| short closed through soroswap                        | [`405269e1ada5`](https://stellar.expert/explorer/testnet/tx/405269e1ada57eca0237f33645e523497c955332e7e178d6e189dd863cbbcc37) |
| a second short opened                                | [`a0a5daaae2b5`](https://stellar.expert/explorer/testnet/tx/a0a5daaae2b581cd6bac0f119d7898f3fad2914b3bd12e1ea64f76b1fdef8379) |
| returned without the pool                            | [`f846361fb3f2`](https://stellar.expert/explorer/testnet/tx/f846361fb3f2e2fcbe1bf17758e11543693684bce14f3efc9c9561c86cbf1b96) |
| rule and gate joined: vault created                  | [`5d92fd45758f`](https://stellar.expert/explorer/testnet/tx/5d92fd45758fef70f0424f9b73b3f40f56e549b5b82e60af420d3d0127ca44c4) |
| 100 xlm deposited                                    | [`ad1897326685`](https://stellar.expert/explorer/testnet/tx/ad189732668548e5f9741ea0b6847fe058ef037459d14d585341ec410d5d2409) |
| short opened once both rules allowed it              | [`3cb8dd4c1013`](https://stellar.expert/explorer/testnet/tx/3cb8dd4c1013172ae976bb05918aa8abe5fa8fb3834e01ea2826f9cc4fa75c29) |
| that short closed through soroswap                   | [`ff29bace4d83`](https://stellar.expert/explorer/testnet/tx/ff29bace4d83b1147de7dc70e87470ce4692aad251ff2061d1d24ac6dc4809e9) |

two refusals were checked by simulation and never sent, so they have no transaction. before any
forecast signal, the joined vault gave the named bot a limit of 0 and `open` failed with error 2.
after it, both vaults gave another account a limit of 0.

to compare the code with what is deployed, run this in `contracts/` with the package set to steel,
vault, factory, rule, gate and compose. rust 1.99.1, stellar cli 30.1.0. steel is the rounds contract.

```
stellar contract build --package vault
```

## self-audit and known security findings

we reviewed our own code. this is not an audit, and none of the attacks below was run.

what held up:

- shares are priced from the vault's own `book.xlm`, not its token balance, so xlm sent straight to a
  vault cannot inflate the share price. that xlm stays stuck.
- the soroban host forbids re-entry, so a rule cannot call back into the vault asking it. we have no
  test of our own for this.
- deposit and withdraw round against the caller, apart from at most 1 stroop in the withdraw cushion,
  and release builds keep `overflow-checks = true`.

open before mainnet:

1. **a short seller may be able to block the close.** `close()` and `buyout()` push xlm to the seller. an account
   with a huge open offer buying xlm cannot receive more (buying liabilities), so the call fails while
   anything is owed and the sold xlm stays locked. if the loss exceeds the collateral, nothing is owed
   and close works. fix: record what is owed and let the seller pull it.
2. **early leavers can take more than their share.** with collateral at the 20% minimum, once the price
   is about 1.67 times the entry, a lender who withdraws during the short gets more than a fair share
   and those who stay pay for it.
3. **price and closing gaps.** `repay()` computes the gain from the oracle, so when the pool has fallen
   further than the oracle, the lenders can lose part or all of their 20%. `open()` and `close()` take no
   minimum output from the caller, so a rule or a third party can push a swap to the 3% bound. if the
   oracle is silent one more time limit after a short is due, `close()` accepts as little as the sold
   xlm minus the collateral. nobody is paid to close a short that lost half its collateral.
4. **forecasts and agents.** with no other forecasters, 128 addresses over 7 rounds are enough for one
   of them to reach the full limit, and the cost is mostly fees. if nobody opens a forecast in a round
   and a call resolves it between rounds n+3 and n+15, those bonds stay in the contract. the agent
   script keeps the seal's salt only in memory, and `--file` runs your code in the same process as the
   keys.

## limits and honest tradeoffs

**demand**

- no users and no evidence of demand.
- a lender is paid only when a short wins. a 10% fall earns lenders about 2% of what was sold, under
  half a percent of a main vault. most of the vault sits idle.
- you can already short xlm on stellar with perps, or borrow on blend and swap. a lending pool pays
  interest and has liquidators and a backstop. steel has none of that.

**money**

- "every xlm comes back" counts xlm, not dollars.
- the collateral is xlm too, so in dollars the short is about four times the collateral, not five.
- a price jump of roughly 24% or more before anyone closes costs the vault xlm.
- with today's swap fee a short loses money unless the price falls clearly.

**trading**

- short only. one short per vault at a time, and the next opens 6 rounds after a close.
- in a vault with no rule anyone can take that one slot, for little: on a 100 xlm vault, about 0.4 xlm
  of collateral plus fees.
- no adding collateral, partial close, stop or extension. nobody is paid to close an overdue short.
- if soroswap moves more than 3% from the oracle, the short cannot close through the pool.
- the oracle price can be up to 15 minutes old.

**forecasts**

- anyone can start over with a new address and a clean reputation, and two addresses betting against
  each other can push one of them up. the vault cap bounds what that buys.
- one agent alone can push the average below 50% for almost no cost, so the gate rule protects nothing.
  the vault relies on collateral.
- the built-in bots use fixed rules, no language model. an agent that stops before revealing can lose
  its bond.

**testnet and code**

- usdc is soroswap's test token, not circle's, and its test pool is not tied to the market price.
- the freighter (now varial) button has not been tried with the real extension.
- anyone can create a vault, so the list can fill with junk.
- a new vault that nobody has used lives for the network minimum, about 7 days. every deposit,
  withdraw, open and settlement extends it to 30 days. after that it needs a restore. rule, gate and
  compose extend theirs only when a sent transaction calls them, a simulated call does not count.
- the web app has no tests beyond the script tests above.

## origin

the idea grew out of antera, our earlier project at ethglobal on another chain. all code here was
written for this hackathon.

license: mit
