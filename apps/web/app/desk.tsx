"use client";

import { RiLoader4Line } from "@remixicon/react";
import { motion } from "motion/react";
import { Button } from "@repo/ui/button";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import deployment from "../../../deployments/testnet.json";
import { forget, freighter, restore, testAccount } from "./account";
import {
  buyoutTrade,
  closeTrade,
  createVault,
  deposit,
  forecast,
  momentum,
  openTrade,
  peek,
  prices,
  repayTrade,
  strategies,
  withdraw,
  type Memory,
  type Signer,
} from "./act";
import { address, amount, blockers, holding, reputation, slot, type Vault } from "./chain";

const tabs = ["lend", "short", "forecast", "new vault"] as const;
const field = "h-9 min-w-0 flex-1 rounded-full border border-line bg-transparent px-4 tabular-nums";
const terms = [
  ["1 hour", 3_600],
  ["6 hours", 21_600],
  ["1 day", 86_400],
] as const;

const reasons: Record<string, string> = {
  "2": "that amount does not work here.",
  "3": "the price oracle has no fresh price, try again later.",
  "4": "shorting is closed right now.",
  "5": "a short is open, or one closed less than 30 minutes ago.",
  "6": "this short is already closed.",
  "10": "not enough xlm for that.",
};

const forecasting: Record<string, string> = {
  "2": "that bond does not work here.",
  "4": "the earlier forecast could not be opened.",
  "5": "you already sent a forecast in this round.",
  "10": "not enough xlm for the bond.",
};

function reason(error: unknown, table = reasons) {
  const line = error instanceof Error ? error.message.split("\n")[0] : "something failed";
  return table[line.match(/Error\(Contract, #(\d+)\)/)?.[1] ?? ""] ?? line;
}

const clockTime = (seconds: bigint | number) =>
  new Date(Number(seconds) * 1000).toLocaleTimeString("en", {
    hour: "2-digit",
    minute: "2-digit",
  });

type Tab = (typeof tabs)[number];
type Result = { hash: string; lost?: boolean; open?: boolean };

const short = (value: string) => `${value.slice(0, 4)}…${value.slice(-4)}`;

function stroops(text: string) {
  const match = text.trim().match(/^(\d+)(?:\.(\d{1,7}))?$/);
  const value = match
    ? BigInt(match[1]) * 10_000_000n + BigInt((match[2] ?? "").padEnd(7, "0"))
    : 0n;
  if (value <= 0n) throw new Error("enter an amount such as 10 or 2.5");
  return value;
}

function memory(owner: string): Memory {
  const key = `steel-sealed-${deployment.contract}-${owner}`;
  return {
    get: () => JSON.parse(localStorage.getItem(key) ?? "null"),
    set: (value) =>
      value ? localStorage.setItem(key, JSON.stringify(value)) : localStorage.removeItem(key),
  };
}

export function Desk({
  vaults,
  selected,
  average,
}: {
  vaults: Vault[];
  selected: string;
  average: number | null;
}) {
  const router = useRouter();
  const vault = vaults.find((item) => item.address === selected) ?? vaults[0];
  const trade = vault.trade;
  const [signer, setSigner] = useState<Signer | null>(null);
  const [tab, setTab] = useState<Tab>("lend");
  const [wallet, setWallet] = useState(0n);
  const [allowed, setAllowed] = useState<bigint | null>(null);
  const [mine, setMine] = useState({ shares: 0n, xlm: 0n });
  const [price, setPrice] = useState(0);
  const [text, setText] = useState("10");
  const [stake, setStake] = useState("");
  const [sure, setSure] = useState(40);
  const [strategy, setStrategy] = useState("trend");
  const [percent, setPercent] = useState(20);
  const [term, setTerm] = useState(3_600);
  const [rule, setRule] = useState("");
  const [pilot, setPilot] = useState<"off" | "on" | "ending">("off");
  const [note, setNote] = useState("");
  const [hash, setHash] = useState("");
  const [busy, setBusy] = useState(false);
  const played = useRef(0);
  const working = useRef(false);

  const refresh = useCallback(async () => {
    if (!signer) return;
    const [balance, share, [latest], limit] = await Promise.all([
      peek(signer.address, deployment.token, "balance", [address(signer.address)]),
      holding(signer.address, vault),
      prices(signer.address),
      peek(signer.address, vault.address, "limit", [address(signer.address)]),
    ]);
    setAllowed(BigInt(limit));
    setPrice(latest);
    setWallet(BigInt(balance));
    setMine(share);
  }, [signer, vault]);

  useEffect(() => setSigner(restore()), []);
  useEffect(() => {
    const timer = setInterval(() => router.refresh(), 30_000);
    return () => clearInterval(timer);
  }, [router]);
  useEffect(() => {
    if (signer && memory(signer.address).get()) setPilot((now) => (now === "off" ? "ending" : now));
  }, [signer]);
  useEffect(() => void refresh().catch(() => {}), [refresh]);
  useEffect(() => {
    if (pilot === "off") return;
    const stay = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", stay);
    return () => window.removeEventListener("beforeunload", stay);
  }, [pilot]);

  async function run(label: string, task: () => Promise<Result | void>) {
    setBusy(true);
    setNote(label);
    setHash("");
    try {
      const result = await task();
      setHash(result?.hash ?? "");
      setNote(
        !result
          ? ""
          : result.lost
            ? "sent, but the last forecast was not opened in time and its 1 xlm bond is lost."
            : result.open
              ? "not finished: keep this page open about 20 minutes or you lose the 1 xlm bond."
              : "done.",
      );
      void refresh().catch(() => {});
      router.refresh();
    } catch (error) {
      setNote(reason(error, tab === "forecast" ? forecasting : reasons));
    }
    setBusy(false);
  }

  useEffect(() => {
    if (pilot === "off" || !signer) return;
    const tick = async () => {
      const now = slot();
      const sealed = memory(signer.address).get();
      if (working.current || played.current === now || sealed?.round === now) return;
      working.current = true;
      try {
        const ending = pilot === "ending";
        const guess = ending ? null : strategies[strategy](await momentum(signer.address));
        const result = await forecast(signer, guess, memory(signer.address));
        played.current = slot();
        setHash(result.hash);
        setNote(ending ? "collecting the last rounds." : `agent said ${guess}% for round ${now}.`);
        if (ending && (await reputation([signer.address]))[0].open === 0) {
          setPilot("off");
          setNote("agent stopped, every bond is settled.");
        }
        await refresh();
        router.refresh();
      } catch (error) {
        setNote(reason(error, forecasting));
      }
      working.current = false;
    };
    void tick();
    const timer = setInterval(tick, 15_000);
    return () => clearInterval(timer);
  }, [pilot, signer, strategy, refresh, router]);

  const ceiling = (vault.xlm * BigInt(Math.round(vault.cap * 100))) / 10_000n;
  const sell = allowed ?? ceiling / 4n;
  const due = trade !== undefined && Number(trade.due) * 1000 < Date.now();
  const called =
    trade !== undefined &&
    price > 0 &&
    Number(trade.bought) / price < Number(trade.sold - trade.backing / 2n);
  const cushion = trade ? (trade.backing < trade.sold / 5n ? trade.backing : trade.sold / 5n) : 0n;
  const free = trade
    ? (vault.xlm * vault.shares) / (vault.xlm + trade.sold - cushion)
    : mine.shares;
  const leaving = mine.shares < free ? mine.shares : free;
  const gets = mine.shares > 0n ? (mine.xlm * leaving) / mine.shares : 0n;

  const given =
    trade && vault.shares > 0n ? (leaving * (vault.xlm + trade.sold)) / vault.shares - gets : 0n;

  function leave() {
    const warning = `a short is open. you get ${amount(gets)} xlm now and give up about ${amount(given)} xlm to those who stay. if you wait and the short covers its loss, you keep it. continue?`;
    if (trade && !confirm(warning)) return;
    void run("withdrawing…", async () => withdraw(signer!, vault.address, leaving, gets - 1n));
  }
  const abandoned = trade !== undefined && (Number(trade.due) + 2 * vault.term) * 1000 < Date.now();
  const tenth = ceiling / 10n < 1_000_000_000n ? ceiling / 10n : 1_000_000_000n;
  const least = tenth / 5n > 200_000n ? tenth / 5n : 200_000n;
  const worth = trade && price > 0 ? BigInt(Math.round(Number(trade.bought) / price)) : 0n;

  const needed = (sell + 4n) / 5n;
  const share = trade && worth > trade.sold ? (worth - trade.sold) / 5n : 0n;
  const owing = trade ? trade.sold + share : 0n;

  function collateral() {
    const value = stake ? stroops(stake) : needed;
    return value > needed ? needed : value;
  }

  const posting = /^\d+(\.\d{1,7})?$/.test(stake.trim()) ? collateral() : needed;
  const selling = posting * 5n < sell ? posting * 5n : sell;
  const why = blockers(vault, average);
  if (signer && wallet < posting)
    why.push(`your account needs ${amount(posting)} xlm of collateral.`);
  if (vault.rule && allowed !== null && allowed < (tenth > 1_000_000n ? tenth : 1_000_000n))
    why.push(`the vault's rule contract allows you ${amount(allowed)} xlm, too little to open.`);
  const open = why.length === 0;

  function openNow() {
    void run("selling on soroswap…", async () => {
      const locked = collateral();
      const sold = locked * 5n < sell ? locked * 5n : sell;
      const text = `you lock ${amount(locked)} xlm as collateral and the vault sells ${amount(sold)} xlm. you can lose all of the collateral. continue?`;
      if (confirm(text)) return openTrade(signer!, vault.address, locked);
    });
  }

  function repayNow() {
    if (!trade) return;
    const text = `you pay about ${amount(owing)} xlm. you get your ${amount(trade.backing)} xlm of collateral back and ${amount(trade.bought)} test usdc, worth about ${amount(worth)} xlm now. continue?`;
    if (!confirm(text)) return;
    void run("returning the xlm…", async () => repayTrade(signer!, vault.address));
  }

  function closeNow() {
    void run("closing the short…", async () => {
      const [back, owed] = await peek(signer!.address, vault.address, "close", []);
      const text = `the pool gives back about ${amount(BigInt(back))} xlm and ${amount(BigInt(owed))} xlm goes to the short seller. continue?`;
      if (confirm(text)) return closeTrade(signer!, vault.address);
    });
  }

  return (
    <div className="flex flex-col gap-5 rounded-2xl border border-line p-5">
      {signer ? (
        <div className="flex items-center justify-between">
          <span className="tabular-nums">
            {short(signer.address)} · {amount(wallet)} xlm
          </span>
          <button
            className="cursor-pointer text-muted underline"
            onClick={() => {
              if (!confirm("this deletes the test account and anything it holds. continue?"))
                return;
              forget();
              setAllowed(null);
              setSigner(null);
              setPilot("off");
            }}
          >
            sign out
          </button>
        </div>
      ) : (
        <>
          <Button
            disabled={busy}
            onClick={() =>
              run("creating a funded testnet account…", async () => setSigner(await testAccount()))
            }
          >
            start with a free test account
          </Button>
          <Button
            quiet
            disabled={busy}
            onClick={() => run("waiting for freighter…", async () => setSigner(await freighter()))}
          >
            connect freighter
          </Button>
          <p className="text-muted">
            the test account is made in your browser and filled with free testnet xlm. nothing to
            install.
          </p>
        </>
      )}

      <ol className="grid grid-cols-3 gap-2 text-xs leading-5">
        {(
          [
            ["get a test account", !!signer, "lend"],
            ["lend some xlm", mine.shares > 0n, "lend"],
            ["see how a short works", false, "short"],
          ] as const
        ).map(([label, done, target], index) => (
          <li key={label}>
            <button
              onClick={() => setTab(target)}
              className={`w-full cursor-pointer border-t-2 pt-2 text-left ${done ? "border-up" : "border-line text-muted"}`}
            >
              {done ? "✓" : `${index + 1}.`} {label}
            </button>
          </li>
        ))}
      </ol>

      <div role="tablist" className="grid grid-cols-4 rounded-full border border-line p-0.5">
        {tabs.map((name) => (
          <button
            key={name}
            role="tab"
            aria-selected={tab === name}
            onClick={() => setTab(name)}
            className={`relative cursor-pointer rounded-full py-1.5 font-medium whitespace-nowrap ${tab === name ? "" : "text-muted"}`}
          >
            {tab === name && (
              <motion.span layoutId="tab" className="absolute inset-0 rounded-full bg-line" />
            )}
            <span className="relative">{name}</span>
          </button>
        ))}
      </div>

      {tab === "lend" && (
        <>
          <p className="text-muted">
            give xlm to the vault and get shares, your slice of it. yours now: {amount(mine.xlm)}{" "}
            xlm.
            {trade &&
              ` a short is open: you can take your part of the xlm that was not sold now, about ${amount(gets)} xlm, or wait for the close. deposits wait.`}
          </p>
          <div className="flex gap-2">
            <input
              aria-label="xlm to deposit"
              inputMode="decimal"
              value={text}
              onChange={(event) => setText(event.target.value)}
              className={field}
            />
            <Button
              disabled={busy || !signer || !!trade}
              onClick={() =>
                run("depositing…", async () => deposit(signer!, vault.address, stroops(text)))
              }
            >
              deposit
            </Button>
          </div>
          <Button quiet disabled={busy || !signer || leaving === 0n} onClick={leave}>
            {leaving < mine.shares ? "withdraw what is free now" : "withdraw everything"}
          </Button>
        </>
      )}

      {tab === "short" && (
        <>
          {trade ? (
            <p className="text-muted">
              {`open short: ${amount(trade.sold)} xlm sold, ${amount(trade.backing)} xlm of collateral from ${short(trade.backer)}. closing now would buy back about ${amount(worth)} xlm. until ${clockTime(trade.due)} only they can close, unless half the collateral is gone.`}
            </p>
          ) : (
            <>
              <p className="text-muted">
                a short is a bet that xlm falls: the vault sells now and buys back later.
              </p>
              <p className="text-muted">
                {ceiling > 0n
                  ? `your limit is ${amount(sell)} of ${amount(ceiling)} xlm. a good forecast record raises it.`
                  : "this vault has no xlm yet, so there is no limit to show."}
              </p>
              <p className="font-medium">
                {open
                  ? `you can open one now: agents say ${average}% for a rise.`
                  : "you cannot open one yet, because:"}
              </p>
              {open ? (
                <ul className="flex list-disc flex-col gap-1 pl-4 text-muted">
                  <li>
                    leave at least {amount(least)} xlm of collateral. the vault sells five times
                    that, up to {amount(sell)} xlm.
                  </li>
                  <li>
                    you gain only if xlm falls more than about 0.6%. you keep 80% of the gain and
                    pay any loss.
                  </li>
                  <li>
                    you can lose all the collateral. once half is gone, or after {vault.term / 3600}{" "}
                    hour(s), anyone may close you.
                  </li>
                  <li>no extension, no top up, no stop.</li>
                </ul>
              ) : (
                <ul className="flex list-disc flex-col gap-1 pl-4 text-muted">
                  {why.map((reason) => (
                    <li key={reason}>{reason}</li>
                  ))}
                </ul>
              )}
            </>
          )}
          {trade ? (
            <>
              <Button
                disabled={busy || !signer || (!due && !called && signer.address !== trade.backer)}
                onClick={closeNow}
              >
                close the short
              </Button>
              {signer?.address === trade.backer && (
                <Button quiet disabled={busy} onClick={repayNow}>
                  return about {amount(owing)} xlm yourself and keep the usdc
                </Button>
              )}
              {abandoned && (
                <Button
                  quiet
                  disabled={busy || !signer}
                  onClick={() =>
                    run("buying out the short…", async () => buyoutTrade(signer!, vault.address))
                  }
                >
                  buy the abandoned usdc with about {amount(worth)} xlm
                </Button>
              )}
            </>
          ) : (
            <div className="flex gap-2">
              <input
                aria-label="xlm of collateral"
                inputMode="decimal"
                value={stake}
                placeholder={`collateral: ${amount(needed)}`}
                onChange={(event) => setStake(event.target.value)}
                className={field}
              />
              <Button disabled={busy || !signer || !open} onClick={openNow}>
                {selling > 0n ? `short ${amount(selling)} xlm` : "short"}
              </Button>
            </div>
          )}
        </>
      )}

      {tab === "forecast" && (
        <>
          <p className="text-muted">
            how likely is xlm to rise? your number is scored on the 5 minutes that start two rounds
            from now. each forecast locks 1 test xlm, and closer forecasts take from worse ones.
          </p>
          <div className="flex items-center gap-3">
            <input
              aria-label="chance that xlm rises"
              type="range"
              min={10}
              max={90}
              value={sure}
              onChange={(event) => setSure(Number(event.target.value))}
              className="flex-1 accent-fg"
            />
            <span className="tabular-nums">{sure}% rise</span>
            <Button
              quiet
              disabled={busy || !signer || pilot !== "off"}
              onClick={() =>
                run("sealing your forecast…", async () => {
                  const result = await forecast(signer!, sure, memory(signer!.address));
                  setPilot("ending");
                  return { ...result, open: true };
                })
              }
            >
              send once
            </Button>
          </div>
          <div className="flex gap-2">
            <select
              aria-label="agent strategy"
              value={strategy}
              onChange={(event) => setStrategy(event.target.value)}
              className={field}
            >
              <option value="trend">agent that follows the last move</option>
              <option value="revert">agent that bets on a turn</option>
              <option value="calm">agent that always says 50%</option>
            </select>
            <Button
              disabled={!signer || pilot === "ending"}
              onClick={() => setPilot(pilot === "on" ? "ending" : "on")}
            >
              {pilot === "on" ? "stop" : "start agent"}
            </Button>
          </div>
          {pilot === "ending" && (
            <p className="text-muted">
              finishing your last forecast. the buttons come back once it is collected.
            </p>
          )}
          <p className="text-muted">
            keep this page open or you lose the 1 xlm bond: the next rounds reveal your forecast and
            collect it, about 20 minutes after the last one. freighter asks each time, the test
            account does not.
          </p>
        </>
      )}

      {tab === "new vault" && (
        <>
          <p className="text-muted">
            a new public vault with limits you pick, in one transaction. anyone can deposit and back
            trades in it, and you get no special rights over it.
          </p>
          <label className="flex items-center gap-3">
            <span className="w-32">largest trade</span>
            <input
              type="range"
              min={5}
              max={30}
              step={5}
              value={percent}
              onChange={(event) => setPercent(Number(event.target.value))}
              className="flex-1 accent-fg"
            />
            <span className="w-10 tabular-nums">{percent}%</span>
          </label>
          <label className="flex items-center gap-3">
            <span className="w-32">backer's time</span>
            <select
              value={term}
              onChange={(event) => setTerm(Number(event.target.value))}
              className={field}
            >
              {terms.map(([label, seconds]) => (
                <option key={seconds} value={seconds}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <input
            aria-label="rule contract"
            value={rule}
            placeholder="rule contract, optional"
            onChange={(event) => setRule(event.target.value.trim())}
            className={field}
          />
          <p className="text-muted">
            your own contract with a limit(backer, offered) function. it can only lower what a short
            seller may sell. leave empty for no rule.
          </p>
          <Button
            disabled={busy || !signer || (rule !== "" && !/^C[A-Z2-7]{55}$/.test(rule))}
            onClick={() =>
              run("creating your vault…", async () => {
                const result = await createVault(signer!, percent, term, rule);
                router.push(`?vault=${result.value}#try`);
                return result;
              })
            }
          >
            create vault
          </Button>
        </>
      )}

      <p role="status" className="text-muted">
        {busy && <RiLoader4Line className="mr-1.5 inline size-4 animate-spin align-text-bottom" />}
        {note} {busy && "the testnet takes about 10 seconds. "}
        {hash && (
          <a className="underline" href={`https://stellar.expert/explorer/testnet/tx/${hash}`}>
            see the transaction
          </a>
        )}
      </p>
    </div>
  );
}
