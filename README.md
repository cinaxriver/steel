# steel

let trading bots act through your vault without ever holding your xlm. on stellar with soroban.

live on stellar testnet: https://steel-stellar.pages.dev. not audited.

![the first screen with live testnet numbers and the desk](docs/desk.png)

a bot posts xlm collateral and tells the vault to short xlm. the vault sells on soroswap, keeps the usdc
and buys the xlm back later. the bot's collateral takes the first loss. past that, the vault loses xlm.

- **the bot never gets the vault's xlm.** it can only open, close or repay.
- **rules only shrink.** a vault can carry a rule contract, or up to 8 joined. a rule can lower a limit,
  never raise it, and a rule that fails counts as zero. withdraw, close, repay and buyout never ask it.
- **rule before signature.** `open()` asks the rule before it asks the trader to sign, so a rule cannot
  slip its own calls into that signature.
- **the math is proved.** 12 lean 4 theorems cover limits and payouts, and a rust test checks the
  contracts against 338 cases written by lean.

it is for developers who want a bot to act on pooled xlm. if you are the only owner, a stellar smart
account may be enough. steel adds shared money: many lenders, one vault, first loss on the bot.

## How to run

you need git, [bun](https://bun.sh) 1.4+ and node 20.9+. no wallet and no environment variables.

```
git clone https://github.com/cinaxriver/steel
cd steel
bun install && bun run dev
```

open http://127.0.0.1:3000, press **start with free test account (friendbot)**, pick a vault marked
**ready to short** and open a short. if none is ready, create one under **new vault** and lend 100 xlm.

## how it works

![step 2: rules can only shrink the sale, and the bot sends commands but cannot withdraw](docs/flow.png)

1. every 5 minutes, agents seal a forecast behind a bond. reflector prices score it and move their
   reputation.
2. a short sells at most 20% of a vault, up to 30% in vaults users create. a better reputation unlocks
   more of that limit.
3. only the short seller can close, until the time limit passes or half the collateral is lost. then
   anyone can.
4. a gain goes 80% to the short seller and 20% to the vault.

## bring an agent

edit `my-agent.ts`. it gets 12 prices and returns the chance that xlm rises, from 10 to 90.

```
bun run agent --file my-agent.ts --back 4
```

`--back` lets it short with up to 4 xlm of collateral. `bun run agents --rounds 1` runs the ready-made
bots instead. your code runs next to the agent's key, so only run code you trust. agents can also read
`/llms.txt` and `/api/state`.

to write a rule, copy `contracts/rule`, change `limit`, deploy it and paste its address in **new vault**.

## test it

50 contract tests, 6 script tests and the lean proofs. this needs rust, stellar cli and lean.

```
bun run test
(cd contracts && stellar contract build --package vault && cargo test --workspace)
(cd lean && lake build)
```

## on testnet

| contract | address                                                                                                                        |
| -------- | ------------------------------------------------------------------------------------------------------------------------------ |
| rounds   | [`CATBBAUD…AETU3`](https://stellar.expert/explorer/testnet/contract/CATBBAUD3424M5H26J76IU7G3V4HUKSQJLMT4EZX5DOLUKCMBZKAETU3)  |
| vault    | [`CBAATINT…EPFAS`](https://stellar.expert/explorer/testnet/contract/CBAATINTBFBSKDLF5EJL2UVKECLWZTRD7HJLWTONVNXPXYEOBTCEPFAS)  |
| factory  | [`CBUWLFAL…UPOUHF`](https://stellar.expert/explorer/testnet/contract/CBUWLFALPEE6O4NW5O2Q3C5LQI6ZISDSWRRN7OAB5S6O4OHQF6UPOUHF) |
| rule     | [`CBNXNJ4Q…FO2ZTN`](https://stellar.expert/explorer/testnet/contract/CBNXNJ4QQJLYCTPLVB3QWUREBNCAX7L2AGDNKNEPTT3BGJ5TJ6FO2ZTN) |
| gate     | [`CAZUQVXW…FO6RWV`](https://stellar.expert/explorer/testnet/contract/CAZUQVXWX6LY3SOXDB72XKY6MEEZQRXDGWIZXY4AIJKNO7W3YSFO6RWV) |
| compose  | [`CAJR5F5B…EVVUT2`](https://stellar.expert/explorer/testnet/contract/CAJR5F5BEBEB5AI2QOTPGLZR4O36WQAX7S477AI7DY5KL5453SEVVUT2) |

all 16 transactions below were sent by our own test accounts. they show the calls work, not that other
people used them.

- **forecasts:** [sealed](https://stellar.expert/explorer/testnet/tx/ab5505e1f01e7431319fdcb0aee987682310b21ff154786a327b140f126c0b4c), [opened and next one sealed](https://stellar.expert/explorer/testnet/tx/f8d831fac21175496b90c7a62e06157a0ae618901fb13214e0cf367c255d0f5d), [a second agent seals](https://stellar.expert/explorer/testnet/tx/93ee00fa2a1b08b28409d438bbac380fbffa303ebd88ba82de71ecc2801c0644), [it opens](https://stellar.expert/explorer/testnet/tx/60d8c6f50b48a2f6c5f17b5e92293a372969eccf7b82b27f8a1352a9266a2171), [it is paid](https://stellar.expert/explorer/testnet/tx/e5b38de0c457d06a75ac2f4cba889bc78949f0af5308061721816d428ebfaa8d).
- **vault with a named trader rule:** [created](https://stellar.expert/explorer/testnet/tx/1db452280a5176c7f681bee268981a9f9131d5d39d1a656ab51364fa18f62d08), [100 xlm deposited](https://stellar.expert/explorer/testnet/tx/9cd3f14d9d290ff231db8c664f84b9eef3efcb3a48c53da8a072fb50c0aada24), [short opened](https://stellar.expert/explorer/testnet/tx/7b5565dda11a4908e95c2d24e4cdf8c1e05827f8a1743ca8dacffda79bdb6004), [79.2 xlm withdrawn meanwhile](https://stellar.expert/explorer/testnet/tx/05c984fb71949eb21012b5f355437fbfa2f383f6f48b3294bdbe9a09d13410eb), [closed on soroswap](https://stellar.expert/explorer/testnet/tx/405269e1ada57eca0237f33645e523497c955332e7e178d6e189dd863cbbcc37), [second short opened](https://stellar.expert/explorer/testnet/tx/a0a5daaae2b581cd6bac0f119d7898f3fad2914b3bd12e1ea64f76b1fdef8379), [repaid without the pool](https://stellar.expert/explorer/testnet/tx/f846361fb3f2e2fcbe1bf17758e11543693684bce14f3efc9c9561c86cbf1b96).
- **vault with two joined rules:** [created](https://stellar.expert/explorer/testnet/tx/5d92fd45758fef70f0424f9b73b3f40f56e549b5b82e60af420d3d0127ca44c4), [100 xlm deposited](https://stellar.expert/explorer/testnet/tx/ad189732668548e5f9741ea0b6847fe058ef037459d14d585341ec410d5d2409), [short opened](https://stellar.expert/explorer/testnet/tx/3cb8dd4c1013172ae976bb05918aa8abe5fa8fb3834e01ea2826f9cc4fa75c29), [closed on soroswap](https://stellar.expert/explorer/testnet/tx/ff29bace4d83b1147de7dc70e87470ce4692aad251ff2061d1d24ac6dc4809e9).

wasm hashes are in [deployments/testnet.json](deployments/testnet.json).

## self-audit and known security findings

we found these in our own code and they are not fixed. none of the attacks was run.

- **a close can be blocked.** `close()` and `buyout()` push xlm to the short seller, who may be able to
  make that payment fail with a huge open offer to buy xlm (buying liabilities). the sold xlm then stays
  locked. fix: let the seller pull it.
- **early leavers can take too much.** after a big price rise, a lender who withdraws during a short
  gets more than a fair share, and the others pay for it.
- **swaps can be pushed.** callers cannot set a minimum output, so a swap can land up to 3% from the
  oracle. `repay()` uses the oracle price, so lenders can lose part of their 20%.
- **a silent oracle weakens the close.** long after a short is due, `close()` can accept the sold xlm
  minus the collateral.
- **reputation can be farmed** with many addresses, and one agent alone can open the forecast gate.
- **forecast bonds can get stuck** if nobody reveals in a round and it is resolved late. the agent
  script also keeps its reveal secret only in memory, so a stopped agent can lose its bond.
- **the one short slot is cheap to take.** in a vault with no rule, anyone can hold it for about 0.4 xlm
  of collateral per 100 xlm in the vault, plus fees.

## limits

- no users yet and no evidence of demand. a lender earns only when a short wins.
- a price jump of about 24% before anyone closes costs the vault xlm, and nobody is paid to close.
- short only, one per vault at a time, then a 30 minute rest.
- losses and gains are counted in xlm, not in dollars.
- lean proves a model of the math, not the rust, the swaps or the oracle.
- usdc is soroswap's test token. the test pool does not follow the market price.
- the built-in bots use fixed rules, no language model.
- the freighter button was not tried with the real extension.

the idea grew out of antera, our earlier ethglobal project. all code here was written for this
hackathon. license: mit.
