import deployment from "../deployments/testnet.json";

type Open = { chance: number; salt: string };

const strategies: Record<string, (rose: boolean) => number> = {
  trend: (rose) => (rose ? 6500 : 3500),
  revert: (rose) => (rose ? 4000 : 6000),
  calm: () => 5000,
};

const slot = deployment.slot;
const rounds = Number(process.argv[2] ?? 3);
const env = { ...process.env, STELLAR_NO_UPDATE_CHECK: "1" };

function stellar(args: string[], input?: string) {
  const run = Bun.spawnSync(["stellar", ...args], {
    env,
    stdin: input ? Buffer.from(input) : undefined,
  });
  const out = run.stdout.toString().trim();
  const log = run.stderr.toString();
  if (run.exitCode !== 0) throw new Error(log);
  return { out, hash: log.match(/Signing transaction: (\w+)/)?.[1] };
}

function invoke(id: string, source: string, send: string, call: string[]) {
  return stellar([
    "contract",
    "invoke",
    "--id",
    id,
    "--source-account",
    source,
    "--network",
    "testnet",
    `--send=${send}`,
    "--",
    ...call,
  ]);
}

function join(name: string) {
  const alias = `steel-${name}`;
  try {
    return { name, alias, address: stellar(["keys", "address", alias]).out };
  } catch {
    stellar(["keys", "generate", alias, "--network", "testnet", "--fund"]);
    return { name, alias, address: stellar(["keys", "address", alias]).out };
  }
}

const agents = Object.keys(strategies).map(join);
const sealed = new Map<string, Open>();

function rose() {
  const call = ["prices", "--asset", '{"Other":"XLM"}', "--records", "2"];
  const [last, before] = JSON.parse(invoke(deployment.oracle, agents[0].alias, "no", call).out);
  return BigInt(last.price) > BigInt(before.price);
}

function digest(address: string, round: number, open: Open) {
  const value = {
    vec: [{ address }, { u64: String(round) }, { u32: open.chance }, { bytes: open.salt }],
  };
  const xdr = stellar(
    ["xdr", "encode", "--type", "ScVal", "--input", "json", "--output", "single-base64"],
    JSON.stringify(value),
  ).out;
  return new Bun.CryptoHasher("sha256").update(Buffer.from(xdr, "base64")).digest("hex");
}

async function wait(round: number) {
  const time = (round * slot + 200) * 1000;
  await Bun.sleep(Math.max(0, time - Date.now()));
}

function play(agent: (typeof agents)[number], round: number, enter: boolean) {
  const call = ["play", "--agent", agent.address];
  const open = sealed.get(`${agent.name} ${round - 1}`);
  if (open) call.push("--open", JSON.stringify(open));
  if (enter) {
    const next = {
      chance: strategies[agent.name](rose()),
      salt: Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("hex"),
    };
    sealed.set(`${agent.name} ${round}`, next);
    const seal = { hash: digest(agent.address, round, next), bond: deployment.min_bond };
    call.push("--seal", JSON.stringify(seal));
  }
  const { out, hash } = invoke(deployment.contract, agent.alias, "yes", call);
  console.log(`round ${round} ${agent.name} paid ${out} tx ${hash}`);
}

function follow(round: number) {
  try {
    const { out, hash } = invoke(deployment.vault.contract, agents[0].alias, "yes", ["rebalance"]);
    console.log(`round ${round} vault moved ${out} tx ${hash}`);
  } catch (error) {
    console.log(
      `round ${round} vault waits ${String(error).match(/Error\(Contract, #\d+\)/)?.[0]}`,
    );
  }
}

function waiting() {
  return agents.some((agent) => {
    const call = ["agent", "--agent", agent.address];
    const state = JSON.parse(invoke(deployment.contract, agent.alias, "no", call).out);
    return state?.open.length > 0;
  });
}

const now = Date.now() / 1000;
const first = Math.floor(now / slot) + (now % slot > 200 ? 1 : 0);

for (let round = first; round < first + rounds + 12; round++) {
  await wait(round);
  for (const agent of agents) {
    try {
      play(agent, round, round < first + rounds);
    } catch (error) {
      console.log(`round ${round} ${agent.name} failed ${error}`);
      if (String(error).includes("Error(Contract, #4)")) {
        sealed.delete(`${agent.name} ${round - 1}`);
        play(agent, round, round < first + rounds);
      }
    }
  }
  follow(round);
  if (round >= first + rounds && !waiting()) break;
}

for (const agent of agents) {
  const call = ["agent", "--agent", agent.address];
  console.log(agent.name, agent.address, invoke(deployment.contract, agent.alias, "no", call).out);
}
