"use client";

import { getNetwork, isConnected, requestAccess, signTransaction } from "@stellar/freighter-api";
import { Keypair, Networks } from "@stellar/stellar-sdk";
import { fund, keySigner, type Signer } from "./act";

const saved = "steel-test-key";

export function restore() {
  const secret = localStorage.getItem(saved);
  return secret ? keySigner(secret) : null;
}

export function forget() {
  localStorage.removeItem(saved);
}

export async function testAccount() {
  const existing = restore();
  if (existing) return existing;
  const pair = Keypair.random();
  await fund(pair.publicKey());
  localStorage.setItem(saved, pair.secret());
  return keySigner(pair.secret());
}

export async function freighter(): Promise<Signer> {
  if (!(await isConnected()).isConnected) {
    throw new Error("Freighter (now Varial) is not installed. Use a test account instead.");
  }
  const access = await requestAccess();
  if (access.error) throw new Error(access.error.message);
  if ((await getNetwork()).networkPassphrase !== Networks.TESTNET) {
    throw new Error("Switch Freighter (now Varial) to Testnet, then connect again.");
  }
  return {
    address: access.address,
    external: true,
    sign: async (transaction) => {
      const signed = await signTransaction(transaction, {
        networkPassphrase: Networks.TESTNET,
        address: access.address,
      });
      if (signed.error) throw new Error(signed.error.message);
      return signed.signedTxXdr;
    },
  };
}
