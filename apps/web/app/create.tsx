"use client";

import { Button } from "@repo/ui/button";
import { StrKey } from "@stellar/stellar-sdk";
import { useState } from "react";
import { createVault, type Signer } from "./act";
import { field, type Run } from "./form";
import { presets } from "./rules";

const terms = [
  ["1 hour", 3_600],
  ["6 hours", 21_600],
  ["1 day", 86_400],
] as const;

export function Create({
  signer,
  busy,
  run,
  onCreated,
}: {
  signer: Signer | null;
  busy: boolean;
  run: Run;
  onCreated: (address: string) => void;
}) {
  const [percent, setPercent] = useState(20);
  const [term, setTerm] = useState(3_600);
  const [choice, setChoice] = useState("none");
  const [custom, setCustom] = useState("");
  const preset = presets.find((item) => item.key === choice);
  const rule = preset ? preset.address : custom;
  const invalid = !preset && !StrKey.isValidContract(custom);

  return (
    <>
      <p className="text-muted">
        A new public vault with limits you pick, in one transaction. Anyone can lend to it or trade
        in it, and you get no special rights over it. It does not rest: lend, then short at once.
      </p>
      <label className="flex flex-col gap-1">
        <span className="font-medium">Largest trade (share of the vault)</span>
        <span className="flex items-center gap-3">
          <input
            type="range"
            min={5}
            max={30}
            step={5}
            value={percent}
            onChange={(event) => setPercent(Number(event.target.value))}
            className="min-w-0 flex-1 accent-fg"
          />
          <span className="w-10 font-mono tabular-nums">{percent}%</span>
        </span>
      </label>
      <label className="flex flex-col gap-1">
        <span className="font-medium">Max duration</span>
        <select
          value={term}
          onChange={(event) => setTerm(Number(event.target.value))}
          className={`${field} flex-none`}
        >
          {terms.map(([label, seconds]) => (
            <option key={seconds} value={seconds}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1">
        <span className="font-medium">Rule</span>
        <select
          value={choice}
          onChange={(event) => setChoice(event.target.value)}
          className={`${field} flex-none`}
        >
          {presets.map((item) => (
            <option key={item.key} value={item.key}>
              {item.option}
            </option>
          ))}
          <option value="custom">Custom contract address</option>
        </select>
      </label>
      <p className="text-muted">
        {preset
          ? preset.about
          : "Your contract needs a limit(backer, offered) function. It can only lower a limit."}
      </p>
      {preset?.address && <p className="font-mono text-xs break-all">{preset.address}</p>}
      {!preset && (
        <>
          <input
            aria-label="Rule contract address"
            aria-invalid={invalid}
            value={custom}
            placeholder="C…"
            onChange={(event) => setCustom(event.target.value.trim())}
            className={`${field} flex-none`}
          />
          {invalid && <p className="text-down">Enter a valid Soroban C... contract address.</p>}
        </>
      )}
      <Button
        disabled={busy || !signer || invalid}
        onClick={() =>
          run("Creating your vault…", async () => {
            const result = await createVault(signer!, percent, term, rule);
            onCreated(result.value);
            return {
              hash: result.hash,
              message: "Vault created and selected. Lend to it, then open a short.",
            };
          })
        }
      >
        Create vault
      </Button>
      {!signer && <p className="text-muted">Start a test account to create a vault.</p>}
    </>
  );
}
