import { Keypair } from "@stellar/stellar-sdk";
import { execSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import deployment from "../../../deployments/testnet.json";
import {
  closeTrade,
  forecast,
  fund,
  keySigner,
  momentum,
  openTrade,
  peek,
  prices,
  strategies,
  type Memory,
  type Sealed,
} from "../app/act";
import { address, reputation, slot, state, type Vault } from "../app/chain";

const { values } = parseArgs({
  options: {
    name: { type: "string" },
    strategy: { type: "string", default: "trend" },
    forecast: { type: "string" },
    file: { type: "string" },
    back: { type: "string" },
    vault: { type: "string", default: deployment.vault.contract },
    rounds: { type: "string", default: "3" },
    all: { type: "boolean" },
  },
});

async function join(name: string) {
  const file = new URL(`../../../.agent-${name}`, import.meta.url);
  if (!existsSync(file)) {
    const pair = Keypair.random();
    await fund(pair.publicKey());
    writeFileSync(file, pair.secret(), { mode: 0o600 });
  }
  return keySigner(readFileSync(file, "utf8").trim());
}

function player(name: string, strategy: string) {
  return join(name).then((signer) => {
    let sealed: Sealed | null = null;
    const memory: Memory = { get: () => sealed, set: (value) => (sealed = value) };
    return { name, strategy, signer, memory };
  });
}

const players: Awaited<ReturnType<typeof player>>[] = [];
if (values.all) {
  for (const name of Object.keys(strategies)) players.push(await player(name, name));
} else {
  players.push(await player(values.name ?? "mine", values.strategy));
}

const stake = values.all ? "4" : values.back;
const backer = stake ? (values.all ? await join("backer") : players[0].signer) : null;

if (values.file || values.forecast) {
  console.log("your forecast code runs with access to the agent keys. run only code you trust,");
  console.log("and give an agent only what you can lose: nothing on chain limits its spending.");
}

const file = values.file ? await import(resolve(values.file)) : {};
const own = file.default;
const rule = file.trade;

async function guess(strategy: string, owner: string) {
  let percent: number;
  if (own) percent = Number(await own(await prices(owner)));
  else if (values.forecast) {
    const input = JSON.stringify(await prices(owner));
    percent = Number(
      execSync(values.forecast, { input, encoding: "utf8", timeout: 60_000 }).trim(),
    );
  } else percent = strategies[strategy](await momentum(owner));
  if (percent >= 10 && percent <= 90) return percent;
  throw new Error(`a forecast must be a number from 10 to 90, got ${percent}`);
}

async function attempt(label: string, task: () => Promise<{ hash: string; value: unknown }>) {
  try {
    const { hash, value } = await task();
    console.log(`${label}: ${String(value)} tx ${hash}`);
  } catch (error) {
    console.log(`${label}: ${String(error).split("\n")[0]}`);
  }
}

async function decide(owner: string, vault: Vault, average: number | null) {
  if (!rule || !backer) return null;
  const limit = await peek(owner, vault.address, "limit", [address(backer.address)]);
  return rule({
    prices: await prices(owner),
    average,
    limit: Number(limit) / 1e7,
    open: vault.trade?.backer === backer.address,
  });
}

async function settle(round: number) {
  const { vaults, average } = await state();
  const vault = vaults.find((item) => item.address === values.vault);
  if (!vault) throw new Error(`no vault at ${values.vault}`);
  const { blocked, trade } = vault;
  if (backer && !trade && blocked.length > 0) {
    console.log(`round ${round}: cannot short. ${blocked.join(" ")}`);
  }
  const overdue = trade !== undefined && Number(trade.due) * 1000 < Date.now();
  const [price] = trade ? await prices(players[0].signer.address) : [0];
  const losing =
    trade !== undefined && Number(trade.bought) / price < Number(trade.sold - trade.backing / 2n);
  const choice = await decide(players[0].signer.address, vault, average);
  const mine = trade !== undefined && trade.backer === backer?.address;
  if (trade && ((mine && (!rule || choice === "close")) || overdue || losing)) {
    const closer = backer ?? players[0].signer;
    await attempt(`round ${round} close`, () => closeTrade(closer, vault.address));
  } else if (backer && !trade && blocked.length === 0) {
    const limit = await peek(backer.address, vault.address, "limit", [address(backer.address)]);
    const wanted = rule ? Math.min(Number(choice) || 0, Number(stake)) : Number(stake);
    const collateral = Math.min(wanted, Math.ceil(Number(limit) / 5) / 1e7);
    if (collateral > 0) {
      await attempt(`round ${round} open`, () =>
        openTrade(backer, vault.address, BigInt(Math.round(collateral * 1e7))),
      );
    }
  }
  const waiting = await reputation(players.map(({ signer }) => signer.address));
  const now = (await state()).vaults.find((item) => item.address === values.vault);
  const held = backer && now?.trade?.backer === backer.address;
  return round >= last && !held && waiting.every(({ open }) => open === 0);
}

const first = slot();
const last = first + Number(values.rounds);

for (let round = first; ; round++) {
  const start = (round * deployment.slot + 20) * 1000;
  await new Promise((done) => setTimeout(done, Math.max(0, start - Date.now())));
  for (const { name, strategy, signer, memory } of players) {
    await attempt(`round ${round} ${name}`, async () => {
      const percent =
        round < last
          ? await guess(strategy, signer.address).catch((error) => {
              console.log(String(error).split("\n")[0]);
              return null;
            })
          : null;
      return forecast(signer, percent, memory);
    });
  }
  const done = await settle(round).catch((error) => {
    console.log(String(error).split("\n")[0]);
    return false;
  });
  if (done) break;
}
