# steel

a vault for trading bots you do not have to trust, on stellar with soroban. the bot posts collateral
and tells the vault to sell. it never takes the vault's xlm out. the first working use is a short on
xlm: the vault sells on soroswap, keeps the usdc and buys the xlm back later, and the bot's collateral
takes the first loss. past what the collateral covers, the vault loses xlm.

stellar testnet. not audited.

## what is in it

- **the bot does not get the xlm.** it can have the vault sell and buy back on soroswap, or hand back
  every sold xlm itself and keep the usdc. it cannot withdraw.
- **rules that only shrink.** a vault can carry a rule contract, or several joined. a rule can lower a
  limit, never raise it. withdraw, close, repay and buyout never ask a rule.
- **proved arithmetic.** lean 4 theorems cover the limit, the payout and rule chains. lean also writes
  338 cases that a rust test runs against the contracts.
- **rule before signature.** the vault asks the rule before it asks the seller to sign.

## try it

needs bun 1.4 or newer and internet. no wallet, no environment variables.

```
git clone https://github.com/cinaxriver/steel
cd steel
bun install
bun run dev
```

open http://127.0.0.1:3000 and press "start with a free test account".

- **lend:** deposit and withdraw.
- **short:** open and close.
- **forecast:** send one number, or start a simple agent. it runs while the page is open.
- **new vault:** pick a trade size, a time limit and optionally a rule.

after a short closes, that vault rests for 6 rounds, about 30 minutes. you do not have to wait: in
**new vault** create your own, deposit, and open a short at once.

## who it is for

developers who want a bot to act on pooled xlm without giving it the xlm. this is an experiment. we
have no users and have not shown demand.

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

## security note: a rule and the seller's signature

on soroban a signature covers a tree of calls. `vault.open` calls the rule first and only then
`backer.require_auth()`, so a call made inside the rule is not part of what the seller is asked to
sign. what the tests show:

- `a_rule_cannot_reach_the_short_sellers_money`: a rule tries to move the seller's xlm while the test
  environment approves authorizations (`mock_all_auths`). the open fails and the balance is unchanged.
  with `require_auth` moved above the rule call, this test fails.
- `the_sellers_signature_covers_only_the_open_and_the_collateral`: after a normal open, `env.auths()`
  holds `open` and the collateral transfer and nothing else.

this is unit test evidence. we did not try an attack with a wallet on testnet.

## proofs

`lean/steel.lean` has 12 theorems. among them: any chain of rules only lowers the limit, a better
record never lowers it, a seller never loses more than the collateral in a settlement, and the vault
gets every sold xlm back while the collateral covers the loss.

```
cd lean
lake build
```

lean checks a model, not the rust. the link is `lean/cases.csv`, 338 results for limits, close payouts
and rule chains that a contract test must reproduce. swaps, the oracle, token transfers,
authorization, time, shares, buyout, forecast scoring and storage expiry are not modelled.

## how a short works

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

| contract | address                                                    | wasm sha256                                                        |
| -------- | ---------------------------------------------------------- | ------------------------------------------------------------------ |
| rounds   | `CATBBAUD3424M5H26J76IU7G3V4HUKSQJLMT4EZX5DOLUKCMBZKAETU3` | `f16fdc48859c5cea3850b7c0220dbfe47aa5e03a3cda84e202a639d9e755f75c` |
| vault    | `CBAATINTBFBSKDLF5EJL2UVKECLWZTRD7HJLWTONVNXPXYEOBTCEPFAS` | `b8133905113ff72a5b7be12af5f3024b59d58db83afb39fdb392c93902e440b9` |
| factory  | `CBUWLFALPEE6O4NW5O2Q3C5LQI6ZISDSWRRN7OAB5S6O4OHQF6UPOUHF` | `068a89958d554561b6976ccb68e0e4ba8a88a44b5a93b769ed405c85df30b655` |
| rule     | `CBNXNJ4QQJLYCTPLVB3QWUREBNCAX7L2AGDNKNEPTT3BGJ5TJ6FO2ZTN` | `c8f02e88aa81aea86bfd493ff0632c4386f829d4ae3c66f93ad79ced37d702a0` |
| gate     | `CAZUQVXWX6LY3SOXDB72XKY6MEEZQRXDGWIZXY4AIJKNO7W3YSFO6RWV` | `2222f16d828315d3e32d71336ae3cb46c86a65f211945ec2e5eeb3a085b39d0a` |
| compose  | `CAJR5F5BEBEB5AI2QOTPGLZR4O36WQAX7S477AI7DY5KL5453SEVVUT2` | `961e4b9e80962a41a563123a7b682531eada62a08f5c96c6b5df4ff5e08e5f15` |

oracle `CCYOZJCOPG34LLQQ7N24YXBM7LL62R7ONMZ3G6WZAAYPB5OYKOMJRN63` (reflector), router `CCJUD55AG6W5HAI5LRVNKAE5WDP5XGZBUDS5WNTIVDU7O264UZZE7BRD` (soroswap).

every transaction below was sent by our own test accounts. they show the calls work, not that other
people used them.

| what happened | transaction |
| ------------- | ----------- |

to compare the code with what is deployed, run this in `contracts/` with the package set to steel,
vault, factory, rule, gate and compose. rust 1.99.1, stellar cli 30.1.0. steel is the rounds contract.

```
stellar contract build --package vault
```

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
- the built-in bots use fixed rules, no language model. an agent that stops before revealing loses its
  bond.

**testnet and code**

- usdc is soroswap's test token, not circle's, and its test pool is not tied to the market price.
- the freighter button has not been tried with the real extension.
- anyone can create a vault, so the list can fill with junk.
- storage expires 30 days after the last extension and then needs a restore.
- the web app has no tests beyond the script tests above.

## origin

the idea grew out of antera, our earlier project at ethglobal on another chain. all code here was
written for this hackathon.

license: mit
