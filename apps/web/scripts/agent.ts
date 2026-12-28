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
  prices,
  strategies,
  type Memory,
  type Sealed,
} from "../app/act";
import { reputation, slot, state } from "../app/chain";

const { values } = parseArgs({
  options: {
    name: { type: "string" },
    strategy: { type: "string", default: "trend" },
    forecast: { type: "string" },
    file: { type: "string" },
    back: { type: "string" },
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
const backer = stake ? await join("backer") : null;

if (values.file || values.forecast) {
  console.log("your forecast code runs with access to the agent keys. run only code you trust,");
  console.log("and give an agent only what you can lose: nothing on chain limits its spending.");
}

const own = values.file ? (await import(resolve(values.file))).default : null;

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

async function settle(round: number) {
  const { average, trading_allowed, vaults } = await state();
  if (backer && !trading_allowed && !vaults[0].trade) {
    console.log(`round ${round}: the door is shut, average ${average ?? "not ready"}`);
  }
  const trade = vaults[0].trade;
  const overdue = trade !== undefined && Number(trade.due) * 1000 < Date.now();
  const [price] = trade ? await prices(players[0].signer.address) : [0];
  const losing =
    trade !== undefined && Number(trade.bought) / price < Number(trade.sold - trade.backing / 2n);
  if (trade && (trade.backer === backer?.address || overdue || losing)) {
    const closer = backer ?? players[0].signer;
    await attempt(`round ${round} close`, () => closeTrade(closer, vaults[0].address));
  } else if (backer && !trade && trading_allowed) {
    await attempt(`round ${round} open`, () =>
      openTrade(backer, vaults[0].address, BigInt(Math.round(Number(stake) * 1e7))),
    );
  }
  const waiting = await reputation(players.map(({ signer }) => signer.address));
  const held = backer && (await state()).vaults[0].trade?.backer === backer.address;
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
