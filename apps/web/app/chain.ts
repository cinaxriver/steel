import { Address, nativeToScVal, rpc, scValToNative, xdr } from "@stellar/stellar-sdk";
import deployment from "../../../deployments/testnet.json";

export type Round = {
  id: number;
  bonded: bigint;
  up: boolean | null;
  weight: bigint;
  weighted: bigint;
};

export type Trade = {
  backer: string;
  backing: bigint;
  sold: bigint;
  bought: bigint;
  due: bigint;
};

export type Vault = {
  address: string;
  xlm: bigint;
  shares: bigint;
  cap: number;
  term: number;
  resting: number;
  rule: string | null;
  trade?: Trade;
};

export const server = new rpc.Server("https://soroban-testnet.stellar.org");
const history = 48;
const shown = 50;

export const symbol = (value: string) => xdr.ScVal.scvSymbol(value);
export const address = (value: string) => new Address(value).toScVal();
export const amount = (value: bigint) => (Number(value) / 1e7).toFixed(2);
export const encode = (data: unknown) =>
  JSON.stringify(data, (_, value) => (typeof value === "bigint" ? value.toString() : value));
export const chance = (round: Round) =>
  round.weight > 0n ? Number(round.weighted / round.weight) / 100 : null;
export const slot = () => Math.floor(Date.now() / 1000 / deployment.slot);

function entry(contract: string, key: xdr.ScVal) {
  return xdr.LedgerKey.contractData(
    new xdr.LedgerKeyContractData({
      contract: new Address(contract).toScAddress(),
      key,
      durability: xdr.ContractDataDurability.persistent,
    }),
  );
}

const name = (...parts: xdr.ScVal[]) => xdr.ScVal.scvVec(parts);

async function read(keys: xdr.LedgerKey[]) {
  const { entries } = await server.getLedgerEntries(...keys);
  return entries.flatMap((found) =>
    found.val.type === "contractData"
      ? [{ key: found.val.contractData.key, value: found.val.contractData.val }]
      : [],
  );
}

export async function rounds(): Promise<Round[]> {
  const now = slot();
  const keys = Array.from({ length: history }, (_, index) =>
    entry(
      deployment.contract,
      name(symbol("Round"), nativeToScVal(BigInt(now - index), { type: "u64" })),
    ),
  );
  const found = await read(keys);
  return found
    .map(({ key, value }) => ({
      ...scValToNative(value),
      id: Number(scValToNative(key)[1]),
    }))
    .sort((left, right) => left.id - right.id);
}

export async function reputation(owners: string[]) {
  const found = await read(
    owners.map((owner) => entry(deployment.contract, name(symbol("Agent"), address(owner)))),
  );
  return owners.map((owner) => {
    const match = found.find(({ key }) => scValToNative(key)[1] === owner);
    const state = match ? scValToNative(match.value) : null;
    return {
      score: state ? Number(state.reputation) / 10_000 : 1,
      open: state ? (state.open as bigint[]).length : 0,
    };
  });
}

async function created() {
  const factory = deployment.factory.contract;
  const [counter] = await read([entry(factory, name(symbol("Count")))]);
  const count = counter ? Number(scValToNative(counter.value)) : 0;
  const keys = Array.from({ length: Math.min(count, shown) }, (_, index) =>
    entry(factory, name(symbol("Vault"), xdr.ScVal.scvU32(count - index - 1))),
  );
  if (keys.length === 0) return [];
  const found = await read(keys);
  return found
    .sort((left, right) => Number(scValToNative(left.key)[1]) - Number(scValToNative(right.key)[1]))
    .map(({ value }) => scValToNative(value) as string);
}

export async function vaults(): Promise<Vault[]> {
  const addresses = [deployment.vault.contract, ...(await created())];
  const found = await server.getLedgerEntries(
    ...addresses.map((id) => entry(id, xdr.ScVal.scvLedgerKeyContractInstance())),
  );
  const stored = new Map(
    found.entries.flatMap((item) => {
      if (item.val.type !== "contractData") return [];
      const value = item.val.contractData.val;
      if (value.type !== "scvContractInstance") return [];
      const id = Address.fromScAddress(item.val.contractData.contract).toString();
      const fields = Object.fromEntries(
        (value.instance.storage ?? []).map((pair) => [
          scValToNative(pair.key)[0] as string,
          scValToNative(pair.val),
        ]),
      );
      return [[id, fields] as const];
    }),
  );
  return addresses.flatMap((id) => {
    const fields = stored.get(id);
    if (!fields) return [];
    return [
      {
        address: id,
        xlm: (fields.Book?.xlm ?? 0n) as bigint,
        shares: (fields.Book?.shares ?? 0n) as bigint,
        cap: Number(fields.Config.cap) / 100,
        term: Number(fields.Config.term),
        resting: (Number(fields.Book?.closed ?? 0n) + 7) * deployment.slot,
        rule: (fields.Config.guard ?? null) as string | null,
        trade: fields.Position as Trade | undefined,
      },
    ];
  });
}

export async function holding(owner: string, vault: Vault) {
  const [found] = await read([entry(vault.address, name(symbol("Shares"), address(owner)))]);
  const shares = found ? BigInt(scValToNative(found.value)) : 0n;
  const trade = vault.trade;
  const cushion = trade ? (trade.backing < trade.sold / 5n ? trade.backing : trade.sold / 5n) : 0n;
  const total = vault.xlm + (trade?.sold ?? 0n) - cushion;
  return { shares, xlm: vault.shares > 0n ? (total * shares) / vault.shares : 0n };
}

export const ceiling = (vault: Vault) =>
  (vault.xlm * BigInt(Math.round(vault.cap * 100))) / 10_000n;

export function smallest(vault: Vault) {
  const tenth = ceiling(vault) / 10n;
  const least = tenth < 1_000_000_000n ? tenth : 1_000_000_000n;
  return least > 1_000_000n ? least : 1_000_000n;
}

export const restingMinutes = (vault: Vault, now = Date.now() / 1000) =>
  Math.max(0, Math.ceil((vault.resting - now) / 60));

export function blockers(vault: Vault, now?: number) {
  const reasons: string[] = [];
  const minutes = restingMinutes(vault, now);
  if (vault.trade) reasons.push("A short is already open. A vault holds one at a time.");
  else if (minutes > 0) {
    reasons.push(`The vault is resting after a short. About ${minutes} more min.`);
  }
  if (vault.xlm === 0n && !vault.trade) reasons.push("The vault is empty. Lend to it first.");
  return reasons;
}

export async function state() {
  const [list, table] = await Promise.all([rounds(), vaults()]);
  const now = slot();
  const gate = list.find((round) => round.id === now - 2);
  const average = gate ? chance(gate) : null;
  return {
    round: now,
    seconds_left: deployment.slot - (Math.floor(Date.now() / 1000) % deployment.slot),
    average,
    rounds: list,
    vaults: table.map((vault) => ({ ...vault, blocked: blockers(vault) })),
  };
}
