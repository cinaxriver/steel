import {
  BASE_FEE,
  Contract,
  Keypair,
  Networks,
  TransactionBuilder,
  nativeToScVal,
  scValToNative,
  xdr,
} from "@stellar/stellar-sdk";
import deployment from "../../../deployments/testnet.json";
import { address, server, symbol } from "./chain";

export type Signer = {
  address: string;
  external?: boolean;
  sign: (transaction: string) => Promise<string>;
};
export type Sealed = { round: number; chance: number; salt: string };
export type Memory = { get: () => Sealed | null; set: (value: Sealed | null) => void };

const stroops = (value: bigint) => nativeToScVal(value, { type: "i128" });
const hex = (bytes: Uint8Array) =>
  Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
const unhex = (text: string) =>
  Uint8Array.from(text.match(/../g) ?? [], (pair) => Number.parseInt(pair, 16));
const record = (fields: Record<string, xdr.ScVal>) =>
  xdr.ScVal.scvMap(
    Object.keys(fields)
      .sort()
      .map((key) => new xdr.ScMapEntry({ key: symbol(key), val: fields[key] })),
  );

export function keySigner(secret: string): Signer {
  const pair = Keypair.fromSecret(secret);
  return {
    address: pair.publicKey(),
    sign: async (transaction) => {
      const built = TransactionBuilder.fromXDR(transaction, Networks.TESTNET);
      built.sign(pair);
      return built.toXDR();
    },
  };
}

export async function fund(owner: string) {
  const reply = await fetch(`https://friendbot.stellar.org?addr=${owner}`);
  if (!reply.ok) throw new Error("The testnet faucet refused. Try again in a minute.");
}

async function draft(owner: string, contract: string, method: string, args: xdr.ScVal[]) {
  const account = await server.getAccount(owner);
  return new TransactionBuilder(account, { fee: BASE_FEE, networkPassphrase: Networks.TESTNET })
    .addOperation(new Contract(contract).call(method, ...args))
    .setTimeout(120)
    .build();
}

export async function peek(owner: string, contract: string, method: string, args: xdr.ScVal[]) {
  const reply = await server.simulateTransaction(await draft(owner, contract, method, args));
  if ("error" in reply) throw new Error(reply.error);
  return reply.result ? scValToNative(reply.result.retval) : null;
}

async function invoke(
  signer: Signer,
  contract: string,
  method: string,
  args: xdr.ScVal[],
  sending?: () => void,
) {
  const ready = await server.prepareTransaction(
    await draft(signer.address, contract, method, args),
  );
  const signed = await signer.sign(ready.toXDR());
  const sent = await server.sendTransaction(TransactionBuilder.fromXDR(signed, Networks.TESTNET));
  if (sent.status !== "PENDING") throw new Error("The network did not accept the transaction.");
  sending?.();
  const done = await server.pollTransaction(sent.hash, {
    attempts: 60,
    sleepStrategy: () => 500,
  });
  if (done.status === "FAILED") throw new Error(`Transaction ${sent.hash} did not succeed`);
  if (done.status !== "SUCCESS") throw new Error(`Transaction ${sent.hash} is not confirmed yet`);
  return { hash: sent.hash, value: done.returnValue ? scValToNative(done.returnValue) : null };
}

export const deposit = (signer: Signer, vault: string, value: bigint) =>
  invoke(signer, vault, "deposit", [address(signer.address), stroops(value)]);

export const withdraw = (signer: Signer, vault: string, shares: bigint, least: bigint) =>
  invoke(signer, vault, "withdraw", [address(signer.address), stroops(shares), stroops(least)]);

export const openTrade = (signer: Signer, vault: string, backing: bigint) =>
  invoke(signer, vault, "open", [address(signer.address), stroops(backing)]);

export const closeTrade = (signer: Signer, vault: string) => invoke(signer, vault, "close", []);

export const repayTrade = (signer: Signer, vault: string) => invoke(signer, vault, "repay", []);

export const buyoutTrade = (signer: Signer, vault: string) =>
  invoke(signer, vault, "buyout", [address(signer.address)]);

export const createVault = (signer: Signer, percent: number, seconds: number, rule: string) =>
  invoke(signer, deployment.factory.contract, "create", [
    address(signer.address),
    xdr.ScVal.scvBytes(Buffer.from(crypto.getRandomValues(new Uint8Array(32)))),
    nativeToScVal(Math.round(percent * 100), { type: "u32" }),
    nativeToScVal(BigInt(seconds), { type: "u64" }),
    rule ? address(rule) : xdr.ScVal.scvVoid(),
  ]);

export async function prices(owner: string) {
  const found: { price: bigint }[] = await peek(owner, deployment.oracle, "prices", [
    xdr.ScVal.scvVec([symbol("Other"), symbol("XLM")]),
    nativeToScVal(12, { type: "u32" }),
  ]);
  return found.map(({ price }) => Number(price) / 1e14);
}

export async function momentum(owner: string) {
  const [now, before] = await prices(owner);
  return now > before;
}

export const strategies: Record<string, (rose: boolean) => number> = {
  trend: (rose) => (rose ? 65 : 35),
  revert: (rose) => (rose ? 40 : 60),
  calm: () => 50,
};

async function clock() {
  const { closeTime } = await server.getLatestLedger();
  return Number(closeTime);
}

export async function forecast(
  signer: Signer,
  percent: number | null,
  memory: Memory,
  again = true,
  bond = BigInt(deployment.min_bond),
): Promise<{ hash: string; value: unknown; lost?: boolean }> {
  const length = deployment.slot;
  let time = await clock();
  const left = length - (time % length);
  if (left < 30) {
    await new Promise((done) => setTimeout(done, (left + 5) * 1000));
    time = await clock();
  }
  const now = Math.floor(time / length);
  const held = memory.get();
  if (held?.round === now) {
    throw new Error("You already sent a forecast in this round.");
  }
  const open =
    held?.round === now - 1
      ? record({
          chance: nativeToScVal(held.chance, { type: "u32" }),
          salt: xdr.ScVal.scvBytes(Buffer.from(unhex(held.salt))),
        })
      : xdr.ScVal.scvVoid();
  let seal: xdr.ScVal = xdr.ScVal.scvVoid();
  let next: Sealed | null = null;
  if (percent !== null) {
    next = {
      round: now,
      chance: Math.round(Math.min(90, Math.max(10, percent)) * 100),
      salt: hex(crypto.getRandomValues(new Uint8Array(32))),
    };
    const sealed = xdr.ScVal.scvVec([
      address(signer.address),
      nativeToScVal(BigInt(now), { type: "u64" }),
      nativeToScVal(next.chance, { type: "u32" }),
      xdr.ScVal.scvBytes(Buffer.from(unhex(next.salt))),
    ]);
    const digest = await crypto.subtle.digest("SHA-256", new Uint8Array(sealed.toXDR()));
    seal = record({
      bond: stroops(bond),
      hash: xdr.ScVal.scvBytes(Buffer.from(digest)),
    });
  }
  try {
    const result = await invoke(
      signer,
      deployment.contract,
      "play",
      [address(signer.address), open, seal],
      () => memory.set(next),
    );
    memory.set(next);
    return result;
  } catch (error) {
    const message = String(error);
    if (message.includes("did not succeed")) {
      memory.set(held);
      if (again) {
        const result = await forecast(signer, percent, memory, false, bond);
        const late = Math.floor((await clock()) / length) > now;
        return { ...result, lost: held !== null && late };
      }
    }
    throw error;
  }
}
