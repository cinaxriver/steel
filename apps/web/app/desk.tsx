"use client";

import { RiCloseLine, RiLoader4Line } from "@remixicon/react";
import { Button } from "@repo/ui/button";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState, type KeyboardEvent } from "react";
import deployment from "../../../deployments/testnet.json";
import { forget, freighter, restore, testAccount } from "./account";
import { deposit, peek, prices, withdraw, type Signer } from "./act";
import { address, amount, holding, type Vault } from "./chain";
import { Create } from "./create";
import { Forecast } from "./forecast";
import { field, stroops, type Run } from "./form";
import { short } from "./rules";
import { Short } from "./short";
import { status, total, VaultList, vaultName } from "./vaults";

const tabs = [
  ["lend", "Lend"],
  ["short", "Short"],
  ["forecast", "Forecast"],
  ["create", "New Vault"],
] as const;
type Tab = (typeof tabs)[number][0];

const vaultErrors: Record<string, string> = {
  "2": "That amount does not work here.",
  "3": "The price oracle has no fresh price. Try again later.",
  "5": "A short is open, or one closed less than 30 minutes ago.",
  "6": "This short is already closed.",
  "10": "Not enough XLM for that.",
  "507":
    "The Soroswap test pool offers less than the vault accepts, usually because its price is more than 3% away from the oracle. Nothing was swapped. Try again later.",
};

function explain(error: unknown, table = vaultErrors) {
  const line = error instanceof Error ? error.message.split("\n")[0] : "Something failed.";
  return table[line.match(/Error\(Contract, #(\d+)\)/)?.[1] ?? ""] ?? line;
}

export function Desk({ vaults, at }: { vaults: Vault[]; at: number }) {
  const router = useRouter();
  const [selected, setSelected] = useState(vaults[0].address);
  const [signer, setSigner] = useState<Signer | null>(null);
  const [tab, setTab] = useState<Tab>("lend");
  const [seen, setSeen] = useState(false);
  const [wallet, setWallet] = useState(0n);
  const [limits, setLimits] = useState<Record<string, bigint>>({});
  const [mine, setMine] = useState({ vault: "", shares: 0n, xlm: 0n });
  const [price, setPrice] = useState(0);
  const [now, setNow] = useState(at);
  const [text, setText] = useState("10");
  const [note, setNote] = useState("");
  const [hash, setHash] = useState("");
  const [busy, setBusy] = useState(false);

  const shown = vaults.filter(
    (item, index) => index === 0 || index >= vaults.length - 5 || item.address === selected,
  );
  const vault = vaults.find((item) => item.address === selected) ?? vaults[0];
  const trade = vault.trade;
  const ready = shown.find(
    (item) => item !== vault && status(item, limits[item.address], now).ready,
  );

  const refresh = useCallback(async () => {
    if (!signer) return;
    const [balance, share, [latest], found] = await Promise.all([
      peek(signer.address, deployment.token, "balance", [address(signer.address)]),
      holding(signer.address, vault),
      prices(signer.address),
      Promise.all(
        vaults.map(async (item) => [
          item.address,
          BigInt(await peek(signer.address, item.address, "limit", [address(signer.address)])),
        ]),
      ),
    ]);
    setLimits(Object.fromEntries(found));
    setPrice(latest);
    setWallet(BigInt(balance));
    setMine({ vault: vault.address, ...share });
  }, [signer, vault, vaults]);

  useEffect(() => setSigner(restore()), []);
  useEffect(() => {
    const timer = setInterval(() => {
      setNow(Date.now() / 1000);
      router.refresh();
    }, 30_000);
    return () => clearInterval(timer);
  }, [router]);
  useEffect(() => void refresh().catch(() => {}), [refresh]);

  const say = useCallback((message: string, transaction = "") => {
    setNote(message);
    setHash(transaction);
  }, []);

  const run: Run = async (label, task, table) => {
    setBusy(true);
    say(label);
    try {
      const result = await task();
      say(result ? (result.message ?? "Done.") : "", result?.hash);
      setNow(Date.now() / 1000);
      void refresh().catch(() => {});
      router.refresh();
    } catch (error) {
      say(explain(error, table));
    }
    setBusy(false);
  };

  function choose(next: Tab) {
    setTab(next);
    if (next === "short") setSeen(true);
  }

  function arrows(event: KeyboardEvent) {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (!step) return;
    event.preventDefault();
    const index = tabs.findIndex(([key]) => key === tab);
    const [next] = tabs[(index + step + tabs.length) % tabs.length];
    choose(next);
    document.getElementById(`tab-${next}`)?.focus();
  }

  const own = mine.vault === vault.address ? mine : { shares: 0n, xlm: 0n };
  const cushion = trade ? (trade.backing < trade.sold / 5n ? trade.backing : trade.sold / 5n) : 0n;
  const free = trade ? (vault.xlm * vault.shares) / (vault.xlm + trade.sold - cushion) : own.shares;
  const leaving = own.shares < free ? own.shares : free;
  const gets = own.shares > 0n ? (own.xlm * leaving) / own.shares : 0n;
  const given =
    trade && vault.shares > 0n ? (leaving * (vault.xlm + trade.sold)) / vault.shares - gets : 0n;
  const worth = vault.shares > 0n ? Number(total(vault)) / Number(vault.shares) : 1;

  function leave() {
    const warning = `A short is open. You get ${amount(gets)} XLM now and give up about ${amount(given)} XLM to those who stay. If you wait and the short covers its loss, you keep it. Continue?`;
    if (trade && !confirm(warning)) return;
    void run("Withdrawing…", async () => withdraw(signer!, vault.address, leaving, gets - 1n));
  }

  const panel = (key: Tab) => ({
    role: "tabpanel",
    id: `panel-${key}`,
    "aria-labelledby": `tab-${key}`,
    hidden: tab !== key,
    className: "flex flex-col gap-4",
  });

  return (
    <div className="grid items-start gap-5 lg:grid-cols-[22rem_minmax(0,1fr)]">
      <div className="flex min-w-0 flex-col gap-5">
        <div className="flex flex-col gap-3 rounded-2xl border border-line p-5">
          {signer ? (
            <>
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold tracking-wide text-muted">
                  {signer.external ? "Freighter (now Varial)" : "Test account"}
                </span>
                <button
                  className="cursor-pointer text-muted underline"
                  onClick={() => {
                    const warning = signer.external
                      ? "This disconnects the wallet from this page. No key is deleted. Continue?"
                      : "This deletes the test account and anything it holds. Continue?";
                    if (!confirm(warning)) return;
                    if (!signer.external) forget();
                    setSigner(null);
                    setLimits({});
                    setMine({ vault: "", shares: 0n, xlm: 0n });
                    say("");
                  }}
                >
                  {signer.external ? "Disconnect wallet" : "Sign out"}
                </button>
              </div>
              <p className="font-mono">{short(signer.address)}</p>
              <p className="font-mono text-2xl font-semibold tabular-nums">{amount(wallet)} XLM</p>
            </>
          ) : (
            <>
              <Button
                disabled={busy}
                onClick={() =>
                  run("Creating your account with Friendbot…", async () => {
                    setSigner(await testAccount());
                    return { message: "Account ready." };
                  })
                }
              >
                Start with Free Test Account (Friendbot)
              </Button>
              <p className="text-muted">
                Made in your browser and filled with free testnet XLM. Nothing to install.
              </p>
              <Button
                quiet
                disabled={busy}
                onClick={() =>
                  run("Waiting for Freighter (now Varial)…", async () => {
                    setSigner(await freighter());
                    return { message: "Freighter (now Varial) connected." };
                  })
                }
              >
                Connect Freighter (now Varial)
              </Button>
              <p className="text-muted">Not tested with the real extension.</p>
            </>
          )}
        </div>
        <VaultList
          vaults={shown}
          selected={vault.address}
          limits={limits}
          now={now}
          onSelect={setSelected}
        />
      </div>

      <div className="flex min-w-0 flex-col gap-5 rounded-2xl border border-line p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="text-base font-semibold">{vaultName(vault)}</h3>
          <a
            className="font-mono text-xs text-muted underline"
            href={`https://stellar.expert/explorer/testnet/contract/${vault.address}`}
          >
            {short(vault.address)}
          </a>
        </div>
        <dl className="grid grid-cols-3 divide-x divide-line rounded-2xl border border-line">
          {[
            ["XLM in vault", amount(total(vault))],
            ["Share value", worth.toFixed(4)],
            ["Max duration", `${vault.term / 3600} h`],
          ].map(([label, value]) => (
            <div key={label} className="p-3 sm:p-4">
              <dt className="text-xs text-muted">{label}</dt>
              <dd className="font-mono text-lg font-semibold tabular-nums sm:text-xl">{value}</dd>
            </div>
          ))}
        </dl>

        <ol className="grid grid-cols-3 gap-2 text-xs leading-5">
          {(
            [
              ["Get a test account", !!signer, "lend"],
              ["Lend some XLM", own.shares > 0n, "lend"],
              [
                "See how a short works",
                seen || (!!signer && trade?.backer === signer.address),
                "short",
              ],
            ] as const
          ).map(([label, done, target], index) => (
            <li key={label}>
              <button
                onClick={() => choose(target)}
                className={`w-full cursor-pointer border-t-2 pt-2 text-left ${done ? "border-up" : "border-line text-muted"}`}
              >
                {done ? "✓" : `${index + 1}.`} {label}
              </button>
            </li>
          ))}
        </ol>

        <div
          role="tablist"
          aria-label="Desk actions"
          onKeyDown={arrows}
          className="grid grid-cols-4 rounded-full border border-line p-0.5"
        >
          {tabs.map(([key, label]) => (
            <button
              key={key}
              id={`tab-${key}`}
              role="tab"
              aria-selected={tab === key}
              aria-controls={`panel-${key}`}
              tabIndex={tab === key ? 0 : -1}
              onClick={() => choose(key)}
              className={`cursor-pointer rounded-full py-1.5 font-medium whitespace-nowrap ${tab === key ? "bg-line" : "text-muted"}`}
            >
              {label}
            </button>
          ))}
        </div>

        <div {...panel("lend")}>
          <p className="text-muted">
            Lend XLM to the vault and get shares. Your position now:{" "}
            <span className="font-mono text-fg">{amount(own.xlm)} XLM</span>.
            {trade &&
              ` A short is open: you can take your part of the XLM that was not sold, about ${amount(gets)} XLM, or wait for the close. Deposits wait.`}
          </p>
          <label className="flex flex-col gap-1">
            <span className="font-medium">Amount (XLM)</span>
            <span className="flex gap-2">
              <input
                inputMode="decimal"
                value={text}
                onChange={(event) => setText(event.target.value)}
                className={field}
              />
              <Button
                disabled={busy || !signer || !!trade}
                onClick={() =>
                  run("Depositing…", async () => deposit(signer!, vault.address, stroops(text)))
                }
              >
                Deposit
              </Button>
            </span>
          </label>
          <Button quiet disabled={busy || !signer || leaving === 0n} onClick={leave}>
            {leaving < own.shares ? "Withdraw what is free now" : "Withdraw everything"}
          </Button>
          {!signer && <p className="text-muted">Start a test account to lend.</p>}
        </div>

        <div {...panel("short")}>
          <Short
            key={vault.address}
            vault={vault}
            signer={signer}
            wallet={wallet}
            allowed={limits[vault.address]}
            price={price}
            now={now}
            busy={busy}
            run={run}
            onSwitch={ready && (() => setSelected(ready.address))}
            onCreate={() => choose("create")}
          />
        </div>

        <div {...panel("forecast")}>
          <Forecast
            key={signer?.address ?? ""}
            signer={signer}
            busy={busy}
            run={run}
            say={say}
            explain={explain}
            refresh={refresh}
          />
        </div>

        <div {...panel("create")}>
          <Create signer={signer} busy={busy} run={run} onCreated={setSelected} />
        </div>

        <p className="border-t border-line pt-4 text-xs text-muted">
          You still risk the dollar price of XLM, a loss larger than the collateral, and bugs in
          contracts that are not audited. Testnet only.
        </p>
      </div>

      <div
        role="status"
        className={`fixed inset-x-4 bottom-4 z-30 mx-auto flex max-w-md items-start gap-3 rounded-2xl border border-line bg-canvas p-4 shadow-lg ${note ? "" : "invisible"}`}
      >
        {busy && <RiLoader4Line className="size-5 shrink-0 animate-spin" />}
        <p className="min-w-0 flex-1 break-words">
          {note} {busy && "The testnet usually takes a few seconds. "}
          {hash && (
            <a className="underline" href={`https://stellar.expert/explorer/testnet/tx/${hash}`}>
              See the transaction
            </a>
          )}
        </p>
        <button aria-label="Dismiss" className="cursor-pointer" onClick={() => say("")}>
          <RiCloseLine className="size-5 text-muted" />
        </button>
      </div>
    </div>
  );
}
