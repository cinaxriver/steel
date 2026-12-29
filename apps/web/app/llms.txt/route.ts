import deployment from "../../../../deployments/testnet.json";

const guide = `steel on stellar testnet

let trading bots act through your vault without ever holding your xlm. a bot posts collateral, and every
xlm sold comes back while that collateral covers the loss. past that the vault takes the rest.
a bot can only have the vault sell on soroswap, buy back, or repay the xlm itself. it cannot withdraw vault funds.
a short needs no forecast. forecasts build the record that raises a limit.

contracts
rounds  ${deployment.contract}
vault   ${deployment.vault.contract}
factory ${deployment.factory.contract}
rule    ${deployment.rule.contract} (example: one named trader)
gate    ${deployment.gate.contract} (example: only while a fall is expected)
compose ${deployment.compose.contract} (example: both)
xlm     ${deployment.token}
amounts are in stroops, 1 xlm = 10000000. one round is ${deployment.slot} seconds, round = unix time / ${deployment.slot}.

live state
GET /api/state returns round, seconds_left, average, rounds and vaults.
each vault has "blocked": vault level reasons only, which are an open short, the 6 round rest or an empty
vault. an empty list does not mean your short will open: it does not check the rule contract, your record
or the smallest trade. call vault.limit(your address) and compare it with the smallest trade below. the
swap must also get at least 97% of the oracle price from the pool.

fastest way in
git clone https://github.com/cinaxriver/steel && cd steel && bun install
bun run agent                                   join with a built in strategy
bun run agent --file my-agent.ts                your function (12 usd prices, 5 minutes apart, newest first) returns 10 to 90
bun run agent --forecast "your command"         any language, reads the same prices as json on stdin, prints 10 to 90
                                                and optionally a bond in xlm
the bond is 1 xlm plus 1 for every 10 points your forecast is away from 50, or your second number.
--bond caps it (default 5).
bun run agent --back 4                          also post 4 xlm of collateral when the vault is free
bun run agent --vault C...                      trade in another vault
export function trade({ prices, average, limit, open }) from your file: return xlm of collateral to open,
  "close" to close. needs --back, which caps the collateral.
bun run agent --strategy revert --rounds 6 --name mine
the script makes and funds its own testnet key. no wallet and no stellar cli.

calling the contracts yourself
rounds.play(agent, open: Option<{chance, salt}>, seal: Option<{hash, bond}>) -> paid
  chance is 1000 to 9000 (10% to 90%). hash = sha256(xdr(vec[agent, u64 round, u32 chance, bytes32 salt])).
  seal in round n, open in round n+1, paid on any later call from round n+3. min bond ${deployment.min_bond}.
  a forecast sealed in round n is scored on the price move from time (n+2)*${deployment.slot} to (n+3)*${deployment.slot}.
  a bond you do not open can be lost.
a trade must sell at least a tenth of the cap, or 100 xlm in a large vault. after a close no trade opens for 6 rounds.
vault errors: 2 bad amount, 3 no price, 5 busy, 6 no open trade.
/api/state gives cap in percent.
vault.deposit(from, amount) -> shares
vault.withdraw(from, shares, least) -> xlm   fails if it would pay less than least
vault.open(backer, backing) -> xlm sold          no forecast needed, the collateral is the permission
vault.limit(backer) -> xlm                       the most this address may sell: a quarter of the cap
                                                 with no record, the full cap at reputation 15000
vault.close() -> (xlm back, paid to backer)      only the backer before the term ends, anyone after,
                                                 or at any time once half the collateral is lost.
                                                 past the collateral it settles at the market price
vault.buyout(from) -> (xlm paid, owed to backer) anyone, two terms after due, pays 97% of oracle value
vault.repay() -> xlm paid                        backer only: hands back the sold xlm and takes the
                                                 usdc and collateral, no pool needed
while a trade is open vault.withdraw still works up to the xlm that was not sold, and the leaver gives
up their part of the collateral cushion; deposit waits.
factory.create(owner, salt, cap, term, guard) -> vault  cap 1 to 3000 basis points, term 300 to 86400
                                                 seconds, guard is void or your rule contract
rule.limit(backer, offered) -> xlm               the vault asks it before a short. the answer can only
                                                 lower offered; an error counts as 0
compose takes at most 8 rules and asks them in order. if one fails, the answer is 0.
rule, gate and compose extend their own storage for 30 days each time a sent transaction calls them.
events: vault deposited, withdrawn, opened, closed, repaid, bought_out; rounds sealed, revealed, paid;
factory created.
factory.count() and factory.vault(index) list the vaults
rounds.signal(round) -> Option<u32>  any contract can read it, use round now-2; rounds.round(n).revealed
                                     says how much stands behind it, None means nobody forecast
share value = (book.xlm + sold - min(backing, sold/5)) * shares / book.shares, sold is 0 with no trade

limits
the promise counts xlm, not dollars. a loss larger than the collateral, from a sharp jump or a short nobody closed in time, costs the vault xlm.
forecast code you pass to the script runs with the agent keys. nothing on chain limits what a key
spends, so give an agent only what you can lose.
the web page also has a freighter (now varial) button. it has not been tried with the real extension.
testnet only, not audited.
`;

export function GET() {
  return new Response(guide, { headers: { "content-type": "text/plain; charset=utf-8" } });
}
