"use client";

import { Button } from "@repo/ui/button";
import { useState } from "react";
import { buyoutTrade, closeTrade, openTrade, peek, repayTrade, type Signer } from "./act";
import { amount, blockers, ceiling, smallest, type Vault } from "./chain";
import { short } from "./rules";
import { field, stroops, type Run } from "./form";

const clockTime = (seconds: bigint) =>
  new Date(Number(seconds) * 1000).toLocaleTimeString("en", {
    hour: "2-digit",
    minute: "2-digit",
  });

export function Short({
  vault,
  signer,
  wallet,
  allowed,
  price,
  now,
  busy,
  run,
  onSwitch,
  onCreate,
}: {
  vault: Vault;
  signer: Signer | null;
  wallet: bigint;
  allowed: bigint | undefined;
  price: number;
  now: number;
  busy: boolean;
  run: Run;
  onSwitch?: () => void;
  onCreate: () => void;
}) {
  const [stake, setStake] = useState("");
  const trade = vault.trade;
  const top = ceiling(vault);
  const sell = allowed ?? (vault.rule ? 0n : top / 4n);
  const needed = (sell + 4n) / 5n;
  const fifth = smallest(vault) / 5n;
  const least = fifth > 200_000n ? fifth : 200_000n;
  const hidden = vault.rule !== null && allowed === undefined;
  const blockedByRule = vault.rule !== null && allowed !== undefined && sell < smallest(vault);

  const why = blockers(vault, now);
  if (blockedByRule) {
    why.push(
      `This vault's rule sets your limit to ${amount(sell)} XLM, too little to open. A forecast record does not change that.`,
    );
  } else if (!hidden && !trade && vault.xlm > 0n && sell < smallest(vault)) {
    why.push("This vault is too small for your limit. Lend more to it first.");
  }
  if (signer && !hidden && wallet < needed && wallet < least) {
    why.push(`Your account needs at least ${amount(least)} XLM of collateral.`);
  }
  const open = why.length === 0 && !hidden;

  const due = trade !== undefined && Number(trade.due) < now;
  const worth = trade && price > 0 ? BigInt(Math.round(Number(trade.bought) / price)) : 0n;
  const called = trade !== undefined && price > 0 && worth < trade.sold - trade.backing / 2n;
  const owing = trade ? trade.sold + (worth > trade.sold ? (worth - trade.sold) / 5n : 0n) : 0n;
  const abandoned = trade !== undefined && Number(trade.due) + 2 * vault.term < now;

  function collateral() {
    const value = stake ? stroops(stake) : needed;
    return value > needed ? needed : value;
  }
  const posting = /^\d+(\.\d{1,7})?$/.test(stake.trim()) ? collateral() : needed;
  const selling = posting * 5n < sell ? posting * 5n : sell;

  function openNow() {
    void run("Selling on Soroswap…", async () => {
      const locked = collateral();
      const sold = locked * 5n < sell ? locked * 5n : sell;
      const text = `You lock ${amount(locked)} XLM as collateral and the vault sells ${amount(sold)} XLM. You can lose all of the collateral. Continue?`;
      if (confirm(text)) return openTrade(signer!, vault.address, locked);
    });
  }

  function repayNow() {
    const text = `You pay about ${amount(owing)} XLM. You get your ${amount(trade!.backing)} XLM of collateral back and ${amount(trade!.bought)} test USDC, worth about ${amount(worth)} XLM now. Continue?`;
    if (!confirm(text)) return;
    void run("Returning the XLM…", async () => repayTrade(signer!, vault.address));
  }

  function closeNow() {
    void run("Closing the short…", async () => {
      const [back, owed] = await peek(signer!.address, vault.address, "close", []);
      const text = `The pool gives back about ${amount(BigInt(back))} XLM and ${amount(BigInt(owed))} XLM goes to the trader. Continue?`;
      if (confirm(text)) return closeTrade(signer!, vault.address);
    });
  }

  if (trade) {
    return (
      <>
        <p className="text-muted" suppressHydrationWarning>
          Open short: {amount(trade.sold)} XLM sold, {amount(trade.backing)} XLM of collateral from{" "}
          <span className="font-mono">{short(trade.backer)}</span>. Closing now would buy back about{" "}
          {amount(worth)} XLM. Until {clockTime(trade.due)} only the trader can close, unless half
          the collateral is gone.
        </p>
        <Button
          disabled={busy || !signer || (!due && !called && signer.address !== trade.backer)}
          onClick={closeNow}
        >
          Close the short
        </Button>
        {signer?.address === trade.backer && (
          <Button quiet disabled={busy} onClick={repayNow}>
            Repay about {amount(owing)} XLM and keep the USDC
          </Button>
        )}
        {abandoned && (
          <Button
            quiet
            disabled={busy || !signer}
            onClick={() =>
              run("Buying out the short…", async () => buyoutTrade(signer!, vault.address))
            }
          >
            Buy the abandoned USDC with about {amount(worth)} XLM
          </Button>
        )}
        {onSwitch && (
          <Button quiet onClick={onSwitch}>
            Switch to a ready vault
          </Button>
        )}
        <Button quiet onClick={onCreate}>
          Create your own vault now (no wait)
        </Button>
      </>
    );
  }

  return (
    <>
      <p className="text-muted">
        A short is a bet that XLM falls: the vault sells on Soroswap now and buys back later.
      </p>
      <p>
        {hidden
          ? "This vault has a rule. Start an account to see your limit."
          : blockedByRule
            ? `The vault's rule limits your account to ${amount(sell)} XLM.`
            : `Your limit is ${amount(sell)} of ${amount(top)} XLM. A better forecast record raises it.`}
      </p>
      {(why.length > 0 || hidden) && (
        <div className="flex flex-col gap-3 rounded-2xl border border-coin p-4">
          <p className="font-semibold">You cannot open a short here yet</p>
          <ul className="flex list-disc flex-col gap-1 pl-4 text-muted">
            {why.map((reason) => (
              <li key={reason}>{reason}</li>
            ))}
          </ul>
          {onSwitch && <Button onClick={onSwitch}>Switch to a ready vault</Button>}
          <Button quiet onClick={onCreate}>
            Create your own vault now (no wait)
          </Button>
        </div>
      )}
      {open && (
        <>
          <label className="flex flex-col gap-1">
            <span className="font-medium">Collateral (XLM)</span>
            <span className="flex gap-2">
              <input
                inputMode="decimal"
                value={stake}
                placeholder={amount(needed)}
                onChange={(event) => setStake(event.target.value)}
                className={field}
              />
              <Button disabled={busy || !signer} onClick={openNow}>
                Short {amount(selling)} XLM
              </Button>
            </span>
          </label>
          <ul className="flex list-disc flex-col gap-1 pl-4 text-muted">
            <li>
              Lock at least {amount(least)} XLM. Left empty, {amount(needed)} XLM is used, the most
              your limit needs. The vault sells five times your collateral.
            </li>
            <li>
              You gain only if XLM falls more than about 0.6%. You keep 80% of the gain and pay any
              loss.
            </li>
            <li>
              You can lose all the collateral. Once half is gone, or after {vault.term / 3600}{" "}
              {vault.term === 3600 ? "hour" : "hours"}, anyone may close your short.
            </li>
            <li>Once open, you cannot add collateral, extend the time or set a stop.</li>
          </ul>
          {!signer && <p className="text-muted">Start a test account to open this short.</p>}
        </>
      )}
    </>
  );
}
