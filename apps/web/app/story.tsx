"use client";

import {
  RiArrowLeftRightLine,
  RiLineChartLine,
  RiPieChartLine,
  RiRobot2Line,
  RiSafe2Line,
} from "@remixicon/react";
import { AnimatePresence, motion, useMotionValueEvent, useScroll } from "motion/react";
import { useRef, useState } from "react";
import { Scene, type Frame } from "./scene";

const icons = [RiSafe2Line, RiArrowLeftRightLine, RiLineChartLine, RiPieChartLine, RiRobot2Line];

const whole = "200 45 420 440";

function scene(
  step: number,
  falls: boolean,
  guess: number,
): Frame & { title: string; text: string } {
  const average = Math.round((35 + 50 + guess) / 3);
  const percent = (value: number, note: string) => ({ value, unit: "%", note });
  const after = falls ? 1000.5 : 1000;
  const xlm = (value: number, note: string) => ({ value, unit: "xlm", note });
  const word = (unit: string, note: string) => ({ value: 0, unit, note });
  return [
    {
      title: "you lend xlm",
      text: "deposit into the vault and own a share of it. take it back in one transaction. while a short is open you can leave early with your part of what was not sold, for a cut of up to 4% (6% in the largest vaults) that stays with the others.",
      view: "10 30 400 300",
      focus: ["saver", "vault"] as const,
      flows: [{ path: "lend", label: "1000 xlm", tone: "coin" }] as const,
      values: {
        saver: word("1000 shares", "your part of the vault"),
        vault: xlm(1000, "waiting for a short"),
        market: word("idle", ""),
        seller: xlm(20, "in their wallet"),
      },
      price: "flat" as const,
      pile: 5,
    },
    {
      title: "someone bets on a fall",
      text: "this is a short. they first leave 20 xlm as collateral, a deposit that covers their loss. then the vault sells five times that, 100 xlm, for test usdc on soroswap. the usdc stays in the vault. nobody takes it without first handing xlm back.",
      view: whole,
      focus: ["vault", "market", "seller"] as const,
      flows: [
        { path: "post", label: "20 xlm", tone: "coin" },
        { path: "sell", label: "100 xlm", tone: "coin" },
        { path: "buy", label: "usdc", tone: "usdc" },
      ] as const,
      values: {
        saver: word("1000 shares", ""),
        vault: xlm(900, "+ usdc + 20 collateral"),
        market: xlm(100, "bought from the vault"),
        seller: word("20 locked", "bets xlm will fall"),
      },
      price: "flat" as const,
      pile: 4,
    },
    {
      title: falls ? "the price falls 3%" : "the price rises 5%",
      text: falls
        ? "the usdc now buys back more than was sold: 102.5 xlm comes home."
        : "the usdc now buys back less than was sold: 94.7 xlm. the contract takes the missing 5.3 from the collateral.",
      view: falls ? "250 40 370 330" : whole,
      focus: falls ? (["vault", "market"] as const) : (["vault", "market", "seller"] as const),
      flows: falls
        ? ([{ path: "buy", label: "102.5 xlm", tone: "coin" }] as const)
        : ([
            { path: "buy", label: "94.7 xlm", tone: "coin" },
            { path: "cover", label: "5.3 xlm", tone: "down" },
          ] as const),
      values: {
        saver: word("1000 shares", ""),
        vault: xlm(falls ? 1002.5 : 1000, falls ? "2.5 more than before" : "made whole"),
        market: word("swapped back", ""),
        seller: word("20 locked", falls ? "was right" : "was wrong"),
      },
      price: falls ? ("falls" as const) : ("rises" as const),
      pile: 5,
    },
    {
      title: "the gain is split, the loss is not",
      text: falls
        ? "of the 2.5 extra, 80% goes to the short seller and 20% stays with the savers."
        : "the savers have every xlm back. the short seller gets what is left of the collateral.",
      view: "10 45 460 440",
      focus: ["saver", "vault", "seller"] as const,
      flows: [{ path: "pay", label: falls ? "22 xlm" : "14.7 xlm", tone: "coin" }] as const,
      values: {
        saver: xlm(after, falls ? "0.5 earned" : "every xlm back"),
        vault: xlm(after, ""),
        market: word("done", ""),
        seller: word(falls ? "+2.0 xlm" : "-5.3 xlm", falls ? "80% of the gain" : "paid the gap"),
      },
      price: falls ? ("falls" as const) : ("rises" as const),
      pile: 5,
    },
    {
      title: average < 50 ? "who decides: agents allow it" : "who decides: agents block it",
      text: "a new short can start only when agents expect no rise. each puts 1 xlm behind a hidden guess, and closer guesses take from worse ones. the average, weighted by bond and reputation, must be below 50%. move yours:",
      view: "100 -185 440 450",
      focus: ["trend", "yours", "calm", "vault"] as const,
      flows: [
        { path: "first", label: "35% + 1 xlm", tone: "fg" },
        { path: "second", label: `${guess}% + 1 xlm`, tone: "coin" },
        { path: "third", label: "50% + 1 xlm", tone: "fg" },
      ] as const,
      values: {
        trend: percent(35, "sees it falling"),
        yours: percent(guess, guess < 50 ? "you see it falling" : "you see it rising"),
        calm: percent(50, "always neutral"),
        vault: percent(average, average < 50 ? "average: allowed" : "average: blocked"),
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
  const track = useRef<HTMLDivElement>(null);
  const [step, setStep] = useState(0);
  const [falls, setFalls] = useState(true);
  const [guess, setGuess] = useState(35);
  const { scrollYProgress } = useScroll({ target: track, offset: ["start start", "end end"] });
  useMotionValueEvent(scrollYProgress, "change", (value) =>
    setStep(Math.max(0, Math.min(4, Math.floor(value * 5)))),
  );
  const now = scene(step, falls, guess);

  function go(index: number) {
    const box = track.current!.getBoundingClientRect();
    const room = box.height - window.innerHeight;
    window.scrollTo({ top: window.scrollY + box.top + (room * (index + 0.5)) / 5 });
  }

  return (
    <div ref={track} className="h-[440vh]">
      <div className="sticky top-0 flex h-dvh flex-col justify-center gap-3 pt-16 sm:-mx-20">
        <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
          <div>
            <h2 className="text-xl font-semibold tracking-tight">how it works</h2>
            <p className="text-muted">scroll to follow the xlm. example numbers.</p>
          </div>
          <div className="flex shrink-0 rounded-full border border-line p-0.5">
            {[true, false].map((down) => (
              <button
                key={String(down)}
                aria-pressed={falls === down}
                onClick={() => setFalls(down)}
                className={`relative cursor-pointer rounded-full px-3 py-1 font-medium ${falls === down ? "" : "text-muted"}`}
              >
                {falls === down && (
                  <motion.span layoutId="price" className="absolute inset-0 rounded-full bg-line" />
                )}
                <span className="relative">{down ? "price falls" : "price rises"}</span>
              </button>
            ))}
          </div>
        </div>
        <Scene frame={now} />
        <div className="grid grid-cols-5 gap-2">
          {icons.map((Icon, index) => (
            <button
              key={index}
              aria-label={`step ${index + 1}`}
              aria-current={index === step ? "step" : undefined}
              onClick={() => go(index)}
              className={`flex cursor-pointer flex-col items-center gap-2 ${index === step ? "" : "text-muted"}`}
            >
              <Icon className="size-5" />
              <span className="h-1 w-full overflow-hidden rounded-full bg-line">
                <motion.span
                  className="block h-full origin-left bg-fg"
                  animate={{ scaleX: index <= step ? 1 : 0 }}
                />
              </span>
            </button>
          ))}
        </div>
        <div className="h-40 sm:h-28">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={`${step}${falls}${now.title}`}
              initial={{ opacity: 0, y: 10, filter: "blur(6px)" }}
              animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
              exit={{ opacity: 0, y: -10, filter: "blur(6px)" }}
              transition={{ duration: 0.2 }}
            >
              <p className="mb-1 text-base font-semibold tracking-tight">
                {step + 1}. {now.title}
              </p>
              <p className="text-muted">{now.text}</p>
            </motion.div>
          </AnimatePresence>
          {step === 4 && (
            <input
              type="range"
              min={10}
              max={90}
              value={guess}
              aria-label="your agent's chance that xlm rises"
              onChange={(event) => setGuess(Number(event.target.value))}
              className="mt-2 w-full accent-coin"
            />
          )}
        </div>
      </div>
    </div>
  );
}
