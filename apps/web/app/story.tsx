"use client";

import { Button } from "@repo/ui/button";
import { useState, type KeyboardEvent } from "react";
import { Scene, type Frame } from "./scene";

const steps = [
  "Deposit XLM",
  "Rules, collateral, swap",
  "Price moves",
  "Collateral settles",
  "Record and rules set the limit",
];

const last = steps.length - 1;

function scene(
  step: number,
  falls: boolean,
  guess: number,
  record: number,
): Frame & { title: string; text: string } {
  const average = Math.round((35 + 50 + guess) / 3);
  const share = Math.min(1, 0.25 + ((record - 100) / 100) * 1.5);
  const xlm = (number: number, note?: string) => ({ number, unit: " XLM", note });
  const percent = (number: number, note: string) => ({ number, unit: "%", note });
  const price = falls ? ("falls" as const) : ("rises" as const);

  if (step === 0) {
    return {
      title: "Deposit XLM",
      text: "The lender deposits and gets shares. Withdrawing is one transaction. Leaving during a short pays out your part of what was not sold, for a cut of up to 4% (6% in the largest vaults).",
      focus: ["saver", "vault"],
      flows: [{ path: "lend", label: "1000 XLM", tone: "coin" }],
      values: {
        saver: { text: "1000 shares", note: "your share" },
        vault: xlm(1000, "waiting for a trade"),
        market: { text: "Idle" },
        seller: { text: "20 XLM", note: "in their wallet" },
      },
      price: "flat",
      pile: 5,
    };
  }
  if (step === 1) {
    return {
      title: "Rules, collateral, swap",
      text: "This is a short, a bet that XLM falls. The bot locks 20 XLM to cover a loss. The sale is at most 5x that, and never more than its forecast record and the vault's rules allow. The vault sells 100 XLM for test USDC on Soroswap and keeps the USDC.",
      focus: ["vault", "market", "seller"],
      flows: [
        { path: "post", label: "20 XLM", tone: "coin" },
        { path: "sell", label: "100 XLM", tone: "coin" },
        { path: "buy", label: "test USDC", tone: "usdc" },
      ],
      values: {
        saver: { text: "1000 shares" },
        vault: xlm(900, "+ USDC + 20 collateral"),
        market: xlm(100, "from the vault"),
        seller: { text: "20 locked", note: "expects a fall" },
      },
      rules: { lines: ["Sale ≤ 100 XLM", "rule · gate · compose", "shrink only"] },
      price: "flat",
      pile: 4,
    };
  }
  if (step === 2) {
    return {
      title: falls ? "The price falls 3%" : "The price rises 5%",
      text: `${
        falls
          ? "The USDC buys back more than was sold: 102.5 XLM."
          : "The USDC buys back only 94.7 XLM. The collateral pays the missing 5.3."
      } Instead of this swap, the bot may repay the XLM itself, plus the vault's 20% of any gain, and take the USDC and its collateral.`,
      focus: ["vault", "market", "seller"],
      flows: [
        { path: "spend", label: "USDC", tone: "usdc" },
        { path: "back", label: falls ? "102.5 XLM" : "94.7 XLM", tone: "coin" },
        ...(falls ? [] : [{ path: "cover" as const, label: "5.3 XLM", tone: "down" as const }]),
      ],
      values: {
        saver: { text: "1000 shares" },
        vault: xlm(falls ? 1002.5 : 1000, falls ? "2.5 more than before" : "made whole"),
        market: { text: "Swapped back" },
        seller: {
          text: "20 locked",
          note: falls ? "was right" : "was wrong",
          tone: falls ? "up" : "down",
        },
      },
      price,
      pile: 5,
    };
  }
  if (step === 3) {
    return {
      title: "Collateral settles, custody intact",
      text: falls
        ? "The bot gets its own 20 XLM back with 80% of the 2.5 XLM gain. The other 20% stays with the lenders."
        : "5.3 XLM of the bot's collateral made the lenders whole. Only the 14.7 XLM left goes back to the bot.",
      focus: ["saver", "vault", "seller"],
      flows: [
        {
          path: "pay",
          label: falls ? "20 collateral + 2.0 gain" : "14.7 collateral left",
          tone: "coin",
        },
      ],
      values: {
        saver: falls
          ? { text: "+0.5 XLM", note: "earned", tone: "up" }
          : { text: "1000 XLM intact", tone: "up" },
        vault: xlm(falls ? 1000.5 : 1000),
        market: { text: "Done" },
        seller: falls
          ? { text: "+2.0 XLM", note: "80% of the gain", tone: "up" }
          : { text: "-5.3 XLM", note: "paid the gap", tone: "down" },
      },
      price,
      pile: 5,
    };
  }
  return {
    title: "Record and rules set the limit",
    text: "Agents bond XLM on hidden forecasts, and closer ones build a record. In a 1000 XLM vault with a 20% cap, record 1.00 may sell 50 XLM and 1.50 may sell 200. A rule can only lower that. The optional gate opens only while the weighted forecast is under 50%.",
    agents: true,
    focus: ["trend", "yours", "calm", "vault", "seller"],
    flows: [
      { path: "first", tone: "fg" },
      { path: "second", tone: "coin" },
      { path: "third", tone: "fg" },
    ],
    values: {
      trend: percent(35, "sees a fall"),
      yours: percent(guess, guess < 50 ? "sees a fall" : "sees a rise"),
      calm: percent(50, "neutral"),
      vault: percent(average, "signal, equal weights"),
      seller: { text: `record ${(record / 100).toFixed(2)}` },
    },
    rules: {
      lines: [
        `Limit ${Math.round(200 * share)} of 200 XLM`,
        "",
        average < 50 ? "gate rule: open" : "gate rule: 0 XLM",
      ],
      share,
    },
    price: "flat",
    pile: 5,
  };
}

function Slider({
  label,
  shown,
  ...props
}: {
  label: string;
  shown: string;
  min: number;
  max: number;
  step?: number;
  value: number;
  onChange: (value: number) => void;
}) {
  return (
    <label className="flex flex-col gap-1 font-medium">
      <span>
        {label} <span className="font-mono">{shown}</span>
      </span>
      <input
        type="range"
        {...props}
        onChange={(event) => props.onChange(Number(event.target.value))}
        className="w-full accent-coin"
      />
    </label>
  );
}

export function Story() {
  const [step, setStep] = useState(0);
  const [falls, setFalls] = useState(true);
  const [guess, setGuess] = useState(35);
  const [record, setRecord] = useState(100);
  const now = scene(step, falls, guess, record);

  function arrows(event: KeyboardEvent) {
    const move = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (!move || event.target instanceof HTMLInputElement) return;
    event.preventDefault();
    setStep(Math.min(last, Math.max(0, step + move)));
  }

  return (
    <div
      role="group"
      aria-label="Five step walkthrough, use the left and right arrow keys"
      tabIndex={0}
      onKeyDown={arrows}
      className="grid min-w-0 gap-3 lg:grid-cols-[18rem_minmax(0,1fr)] lg:grid-rows-[auto_1fr] lg:gap-x-5"
    >
      <div className="flex flex-col gap-2">
        <div className="grid grid-cols-5 gap-2 lg:flex lg:flex-col">
          {steps.map((name, index) => (
            <button
              key={name}
              aria-current={index === step ? "step" : undefined}
              onClick={() => setStep(index)}
              className={`flex cursor-pointer justify-center gap-3 rounded-full border py-2 font-medium lg:justify-start lg:rounded-xl lg:px-4 lg:py-3 lg:text-left ${index === step ? "border-fg" : "border-line text-muted hover:border-muted"}`}
            >
              <span className="font-mono">{index + 1}</span>
              <span className="sr-only lg:not-sr-only">{name}</span>
            </button>
          ))}
        </div>
        <div className="hidden gap-2 pt-1 lg:flex">
          <Button quiet disabled={step === 0} onClick={() => setStep(step - 1)}>
            Back
          </Button>
          <Button quiet disabled={step === last} onClick={() => setStep(step + 1)}>
            Next
          </Button>
        </div>
        <p className="text-base font-semibold lg:hidden">
          {step + 1}. {now.title}
        </p>
      </div>
      <div className="flex min-w-0 flex-col gap-2 rounded-2xl border border-line p-3 sm:p-5 lg:col-start-2 lg:row-span-2 lg:row-start-1">
        <div className="min-h-12">
          {(step === 2 || step === 3) && (
            <div className="flex w-fit rounded-full border border-line p-0.5">
              {[true, false].map((down) => (
                <button
                  key={String(down)}
                  aria-pressed={falls === down}
                  onClick={() => setFalls(down)}
                  className={`cursor-pointer rounded-full px-3 py-1 font-medium ${falls === down ? "bg-line" : "text-muted"}`}
                >
                  {down ? "Price falls -3%" : "Price rises +5%"}
                </button>
              ))}
            </div>
          )}
          {step === last && (
            <div className="grid grid-cols-2 gap-3">
              <Slider
                label="Your forecast"
                shown={`${guess}%`}
                min={10}
                max={90}
                value={guess}
                onChange={setGuess}
              />
              <Slider
                label="Your record"
                shown={(record / 100).toFixed(2)}
                min={100}
                max={150}
                step={5}
                value={record}
                onChange={setRecord}
              />
            </div>
          )}
        </div>
        <Scene frame={now} />
      </div>
      <div className="lg:col-start-1 lg:row-start-2">
        <p className="mb-1 hidden text-base font-semibold lg:block">
          {step + 1}. {now.title}
        </p>
        <p className="text-muted">{now.text}</p>
      </div>
    </div>
  );
}
