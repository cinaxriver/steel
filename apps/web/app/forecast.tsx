"use client";

import { Button } from "@repo/ui/button";
import { useEffect, useRef, useState } from "react";
import deployment from "../../../deployments/testnet.json";
import { forecast, momentum, strategies, type Memory, type Signer } from "./act";
import { reputation, slot } from "./chain";
import { field, type Run } from "./form";

const reasons: Record<string, string> = {
  "2": "That bond does not work here.",
  "4": "The earlier forecast could not be opened.",
  "5": "You already sent a forecast in this round.",
  "10": "Not enough XLM for the bond.",
};

function memory(owner: string): Memory {
  const key = `steel-sealed-${deployment.contract}-${owner}`;
  return {
    get: () => JSON.parse(localStorage.getItem(key) ?? "null"),
    set: (value) =>
      value ? localStorage.setItem(key, JSON.stringify(value)) : localStorage.removeItem(key),
  };
}

export function Forecast({
  signer,
  busy,
  run,
  say,
  explain,
  refresh,
}: {
  signer: Signer | null;
  busy: boolean;
  run: Run;
  say: (note: string, hash?: string) => void;
  explain: (error: unknown, table: Record<string, string>) => string;
  refresh: () => Promise<void>;
}) {
  const [sure, setSure] = useState(40);
  const [strategy, setStrategy] = useState("trend");
  const [pilot, setPilot] = useState<"off" | "on" | "ending">("off");
  const played = useRef(0);
  const working = useRef(false);

  useEffect(() => {
    if (signer && memory(signer.address).get()) setPilot("ending");
  }, [signer]);

  useEffect(() => {
    if (pilot === "off") return;
    const stay = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", stay);
    return () => window.removeEventListener("beforeunload", stay);
  }, [pilot]);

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
        say(
          ending ? "Collecting the last rounds." : `Agent said ${guess}% for round ${now}.`,
          result.hash,
        );
        if (ending && (await reputation([signer.address]))[0].open === 0) {
          setPilot("off");
          say("Agent stopped. Every bond is settled.", result.hash);
        }
        await refresh();
      } catch (error) {
        say(explain(error, reasons));
      }
      working.current = false;
    };
    void tick();
    const timer = setInterval(tick, 15_000);
    return () => clearInterval(timer);
  }, [pilot, signer, strategy, say, explain, refresh]);

  function sendOnce() {
    void run(
      "Sealing your forecast…",
      async () => {
        const result = await forecast(signer!, sure, memory(signer!.address));
        setPilot("ending");
        return {
          hash: result.hash,
          message: result.lost
            ? "Sent, but the last forecast was not opened in time and its 1 XLM bond can be lost."
            : "Sent. Keep this page open for about 20 minutes, or the 1 XLM bond can be lost.",
        };
      },
      reasons,
    );
  }

  return (
    <>
      <p className="text-muted">
        How likely is XLM to rise? Your number is scored on the 5 minutes that start two rounds from
        now. Each forecast here locks 1 test XLM, and closer forecasts take from worse ones.
      </p>
      <label className="flex flex-col gap-1">
        <span className="font-medium">Chance that XLM rises</span>
        <span className="flex items-center gap-3">
          <input
            type="range"
            min={10}
            max={90}
            value={sure}
            onChange={(event) => setSure(Number(event.target.value))}
            className="min-w-0 flex-1 accent-fg"
          />
          <span className="w-10 font-mono tabular-nums">{sure}%</span>
          <Button quiet disabled={busy || !signer || pilot !== "off"} onClick={sendOnce}>
            Send once
          </Button>
        </span>
      </label>
      <div className="flex gap-2">
        <select
          aria-label="Agent strategy"
          value={strategy}
          onChange={(event) => setStrategy(event.target.value)}
          className={field}
        >
          <option value="trend">Agent that follows the last move</option>
          <option value="revert">Agent that bets on a turn</option>
          <option value="calm">Agent that always says 50%</option>
        </select>
        <Button
          disabled={!signer || pilot === "ending"}
          onClick={() => setPilot(pilot === "on" ? "ending" : "on")}
        >
          {pilot === "on" ? "Stop" : "Start agent"}
        </Button>
      </div>
      {pilot === "ending" && (
        <p className="text-muted">
          Finishing your last forecast. The buttons come back once it is collected.
        </p>
      )}
      <p className="text-muted">
        Keep this page open or you lose the 1 XLM bond: later rounds reveal your forecast and
        collect it, about 20 minutes after the last one. The test account signs on its own.
      </p>
    </>
  );
}
