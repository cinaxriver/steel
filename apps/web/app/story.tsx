"use client";

import { Button } from "@repo/ui/button";
import { useState } from "react";
import { Scene, type Frame } from "./scene";

const steps = [
  "Deposit XLM",
  "Bot posts collateral, vault sells",
  "Price moves",
  "Split the gain, collateral absorbs loss",
  "Forecast record scales the limit",
];

const whole = "20 30 600 420";

function scene(
  step: number,
  falls: boolean,
  guess: number,
): Frame & { title: string; text: string } {
  const average = Math.round((35 + 50 + guess) / 3);
  const percent = (value: number, note: string) => ({ value, unit: "%", note });
  const after = falls ? 1000.5 : 1000;
  const xlm = (value: number, note: string) => ({ value, unit: "XLM", note });
  const word = (unit: string, note: string) => ({ value: 0, unit, note });
  return [
    {
      title: "Deposit XLM",
      text: "The lender deposits and gets shares. Withdrawing is one transaction. Leaving during a short pays out your part of what was not sold, for a cut of up to 4% (6% in the largest vaults).",
      view: whole,
      focus: ["saver", "vault"] as const,
      flows: [{ path: "lend", label: "1000 XLM", tone: "coin" }] as const,
      values: {
        saver: word("1000 shares", "your part of the vault"),
        vault: xlm(1000, "waiting for a trade"),
        market: word("Idle", ""),
        seller: xlm(20, "in their wallet"),
      },
      price: "flat" as const,
      pile: 5,
    },
    {
      title: "Bot posts collateral, vault sells",
      text: "This is a short, a bet that XLM falls. A trader with some forecast record locks 20 XLM first, to cover a loss. The vault sells 100 XLM for test USDC on Soroswap and keeps the USDC.",
      view: whole,
      focus: ["vault", "market", "seller"] as const,
      flows: [
        { path: "post", label: "20 XLM", tone: "coin" },
        { path: "sell", label: "100 XLM", tone: "coin" },
        { path: "buy", label: "USDC", tone: "usdc" },
      ] as const,
      values: {
        saver: word("1000 shares", ""),
        vault: xlm(900, "+ USDC + 20 collateral"),
        market: xlm(100, "bought from the vault"),
        seller: word("20 locked", "expects a fall"),
      },
      price: "flat" as const,
      pile: 4,
    },
    {
      title: falls ? "The price falls 3%" : "The price rises 5%",
      text: falls
        ? "The USDC buys back more than was sold: 102.5 XLM."
        : "The USDC buys back only 94.7 XLM. The collateral pays the missing 5.3.",
      view: whole,
      focus: falls ? (["vault", "market"] as const) : (["vault", "market", "seller"] as const),
      flows: falls
        ? ([{ path: "buy", label: "102.5 XLM", tone: "coin" }] as const)
        : ([
            { path: "buy", label: "94.7 XLM", tone: "coin" },
            { path: "cover", label: "5.3 XLM", tone: "down" },
          ] as const),
      values: {
        saver: word("1000 shares", ""),
        vault: xlm(falls ? 1002.5 : 1000, falls ? "2.5 more than before" : "made whole"),
        market: word("Swapped back", ""),
        seller: word("20 locked", falls ? "was right" : "was wrong"),
      },
      price: falls ? ("falls" as const) : ("rises" as const),
      pile: 5,
    },
    {
      title: falls ? "The gain is split" : "The collateral absorbs the loss",
      text: falls
        ? "Of the 2.5 XLM extra, 80% goes to the trader and 20% stays with the lenders."
        : "The lenders have every XLM back. The trader gets what is left of the collateral.",
      view: whole,
      focus: ["saver", "vault", "seller"] as const,
      flows: [{ path: "pay", label: falls ? "22 XLM" : "14.7 XLM", tone: "coin" }] as const,
      values: {
        saver: xlm(after, falls ? "0.5 earned" : "every XLM back"),
        vault: xlm(after, ""),
        market: word("Done", ""),
        seller: word(falls ? "+2.0 XLM" : "-5.3 XLM", falls ? "80% of the gain" : "paid the gap"),
      },
      price: falls ? ("falls" as const) : ("rises" as const),
      pile: 5,
    },
    {
      title: "Forecast record scales the limit",
      text: "Each agent puts XLM behind a hidden forecast. Closer forecasts take from worse ones and build a record. A new address may use a quarter of the vault cap, reputation 1.50 opens all of it. Move your forecast:",
      view: "20 -180 600 580",
      focus: ["trend", "yours", "calm", "vault"] as const,
      flows: [
        { path: "first", label: "35% + 1 XLM", tone: "fg" },
        { path: "second", label: `${guess}% + 1 XLM`, tone: "coin" },
        { path: "third", label: "50% + 1 XLM", tone: "fg" },
      ] as const,
      values: {
        trend: percent(35, "sees it falling"),
        yours: percent(guess, guess < 50 ? "you see it falling" : "you see it rising"),
        calm: percent(50, "always neutral"),
        vault: percent(average, "their average"),
        saver: word("", ""),
        market: word("", ""),
        seller: word("", ""),
      },
      price: "flat" as const,
      pile: 5,
    },
  ].map((frame) => ({ ...frame, focus: [...frame.focus], flows: [...frame.flows] }))[step];
}

export function Story() {
  const [step, setStep] = useState(0);
  const [falls, setFalls] = useState(true);
  const [guess, setGuess] = useState(35);
  const now = scene(step, falls, guess);

  return (
    <div className="grid gap-5 lg:grid-cols-[18rem_minmax(0,1fr)]">
      <div className="flex flex-col gap-2">
        {steps.map((name, index) => (
          <button
            key={name}
            aria-current={index === step ? "step" : undefined}
            onClick={() => setStep(index)}
            className={`flex cursor-pointer gap-3 rounded-xl border px-4 py-3 text-left font-medium ${index === step ? "border-fg" : "border-line text-muted hover:border-muted"}`}
          >
            <span className="font-mono">{index + 1}</span>
            {name}
          </button>
        ))}
        <div className="flex gap-2 pt-1">
          <Button quiet disabled={step === 0} onClick={() => setStep(step - 1)}>
            Back
          </Button>
          <Button quiet disabled={step === steps.length - 1} onClick={() => setStep(step + 1)}>
            Next
          </Button>
        </div>
      </div>
      <div className="flex min-w-0 flex-col gap-3 rounded-2xl border border-line p-5">
        <div className="flex w-fit rounded-full border border-line p-0.5">
          {[true, false].map((down) => (
            <button
              key={String(down)}
              aria-pressed={falls === down}
              onClick={() => setFalls(down)}
              className={`cursor-pointer rounded-full px-3 py-1 font-medium ${falls === down ? "bg-line" : "text-muted"}`}
            >
              {down ? "Price Falls (-3%)" : "Price Rises (+5%)"}
            </button>
          ))}
        </div>
        <Scene frame={now} />
        <div className="min-h-32 sm:min-h-24">
          <p className="mb-1 text-base font-semibold">
            {step + 1}. {now.title}
          </p>
          <p className="text-muted">{now.text}</p>
          {step === 4 && (
            <input
              type="range"
              min={10}
              max={90}
              value={guess}
              aria-label="Your agent's chance that XLM rises"
              onChange={(event) => setGuess(Number(event.target.value))}
              className="mt-2 w-full accent-coin"
            />
          )}
        </div>
      </div>
    </div>
  );
}
