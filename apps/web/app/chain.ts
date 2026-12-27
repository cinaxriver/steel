import { Address, nativeToScVal, rpc, scValToNative, xdr } from "@stellar/stellar-sdk";
import deployment from "../../../deployments/testnet.json";

export type Round = {
  id: number;
  bonded: bigint;
  cover: bigint;
  up: boolean | null;
  weight: bigint;
  weighted: bigint;
};

const server = new rpc.Server("https://soroban-testnet.stellar.org");
const history = 200;

function entry(contract: string, key: xdr.ScVal) {
  return xdr.LedgerKey.contractData(
    new xdr.LedgerKeyContractData({
      contract: new Address(contract).toScAddress(),
      key,
      durability: xdr.ContractDataDurability.persistent,
    }),
  );
}

function name(...parts: xdr.ScVal[]) {
  return xdr.ScVal.scvVec(parts);
}

async function read(keys: xdr.LedgerKey[]) {
  const { entries } = await server.getLedgerEntries(...keys);
  return entries.flatMap((found) =>
    found.val.type === "contractData"
      ? [{ key: found.val.contractData.key, value: found.val.contractData.val }]
      : [],
  );
}

async function rounds(): Promise<Round[]> {
  const now = Math.floor(Date.now() / 1000 / deployment.slot);
  const keys = Array.from({ length: history }, (_, index) =>
    entry(
      deployment.contract,
      name(xdr.ScVal.scvSymbol("Round"), nativeToScVal(BigInt(now - index), { type: "u64" })),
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

async function agents() {
  const list = Object.entries(deployment.agents);
  const keys = list.map(([, address]) =>
    entry(deployment.contract, name(xdr.ScVal.scvSymbol("Agent"), new Address(address).toScVal())),
  );
  const found = await read(keys);
  return list.map(([label, address]) => {
    const match = found.find(({ key }) => scValToNative(key)[1] === address);
    return { label, reputation: match ? Number(scValToNative(match.value).reputation) : 10_000 };
  });
}

async function vault() {
  const [found] = await read([
    entry(deployment.vault.contract, xdr.ScVal.scvLedgerKeyContractInstance()),
  ]);
  const stored = found?.value.type === "scvContractInstance" ? found.value.instance.storage : null;
  const book = stored?.find((item) => scValToNative(item.key)[0] === "Book");
  return book ? (scValToNative(book.val) as { xlm: bigint; usdc: bigint }) : { xlm: 0n, usdc: 0n };
}

export async function load() {
  const [list, table, book] = await Promise.all([rounds(), agents(), vault()]);
  return { rounds: list, agents: table, vault: book, deployment };
}
