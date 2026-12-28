"use client";

import { motion } from "motion/react";
import { useState } from "react";
import { amount, type Vault } from "./chain";
import { Desk } from "./desk";

export function Vaults({
  vaults,
  first,
  average,
}: {
  vaults: Vault[];
  first?: string;
  average: number | null;
}) {
  const [selected, setSelected] = useState(first);
  const [linked, setLinked] = useState(first);
  if (first !== linked) {
    setLinked(first);
    setSelected(first);
  }
  const vault = vaults.find((item) => item.address === selected) ?? vaults[0];
  const total = vault.xlm + (vault.trade?.sold ?? 0n);
  const worth = vault.shares > 0n ? Number(total) / Number(vault.shares) : 1;

  return (
    <>
      {vaults.length > 1 && (
        <div className="flex flex-wrap gap-2">
          {vaults
            .filter((item, index) => index === 0 || index >= vaults.length - 5 || item === vault)
            .map((item) => (
              <button
                key={item.address}
                aria-pressed={item === vault}
                onClick={() => {
                  setSelected(item.address);
                  history.replaceState(null, "", `?vault=${item.address}`);
                }}
                className={`relative cursor-pointer rounded-full border border-line px-3 py-1.5 font-medium ${item === vault ? "" : "text-muted"}`}
              >
                {item === vault && (
                  <motion.span layoutId="vault" className="absolute inset-0 rounded-full bg-line" />
                )}
                <span className="relative">
                  {item === vaults[0] ? "main vault" : `vault ${item.address.slice(0, 4)}`}
                </span>
              </button>
            ))}
        </div>
      )}
      <div className="grid grid-cols-3 divide-x divide-line rounded-2xl border border-line">
        {[
          ["xlm in vault", amount(total)],
          ["share value", worth.toFixed(4)],
          ["a short lasts", `${vault.term / 3600} h`],
        ].map(([label, value]) => (
          <div key={label} className="p-4">
            <p className="text-xs font-medium tracking-wide text-muted">{label}</p>
            <p className="mt-1 text-2xl font-semibold tracking-tight tabular-nums">{value}</p>
          </div>
        ))}
      </div>
      {vault.rule && (
        <p className="text-xs break-all text-muted">
          rule contract {vault.rule}: it can only lower limits. it never holds money.
        </p>
      )}
      <Desk vaults={vaults} selected={vault.address} average={average} />
    </>
  );
}
