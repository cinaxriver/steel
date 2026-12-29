import { Button } from "@repo/ui/button";
import { Suspense, cache, type ReactNode } from "react";
import deployment from "../../../deployments/testnet.json";
import { Agents } from "./agents";
import { amount, reputation, state } from "./chain";
import { Desk } from "./desk";
import { Progress, Theme } from "./motion";
import { Proof } from "./proof";
import { Story } from "./story";
import { total } from "./vaults";
import { Verification } from "./verification";

export const dynamic = "force-dynamic";

const repository = "https://github.com/cinaxriver/steel";

const links = [
  ["Desk", "#desk"],
  ["How It Works", "#how"],
  ["Verification", "#verification"],
  ["Agents", "#agents"],
  ["Proof", "#proof"],
];

const example = [
  ["Price stays", "99.4", "Pays 0.6", "1000"],
  ["Falls 3%", "102.5", "Earns 2.0", "1000.5"],
  ["Rises 5%", "94.7", "Pays 5.3", "1000"],
  ["Jumps 30% at once, left open", "76.5", "Loses all 20", "996.5"],
];

const live = cache(async () => {
  const names = Object.keys(deployment.agents) as (keyof typeof deployment.agents)[];
  const [data, table] = await Promise.all([
    state(),
    reputation(names.map((name) => deployment.agents[name])),
  ]);
  const reputations = names.map((name, index) => ({ name, score: table[index].score }));
  return { data, reputations, at: Date.now() / 1000 };
});

function Part({
  id,
  title,
  lead,
  children,
}: {
  id: string;
  title: string;
  lead: string;
  children: ReactNode;
}) {
  return (
    <section id={id} className="flex scroll-mt-28 flex-col gap-5 md:scroll-mt-20">
      <div>
        <h2 className="text-2xl font-semibold tracking-tight">{title}</h2>
        <p className="text-muted">{lead}</p>
      </div>
      {children}
    </section>
  );
}

function Metric({ label, value, note }: { label: string; value: ReactNode; note: string }) {
  return (
    <div className="flex min-h-28 flex-col justify-between gap-1 rounded-2xl border border-line p-4">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="font-mono text-sm font-semibold tabular-nums sm:text-base">{value}</dd>
      <dd className="text-xs text-muted">{note}</dd>
    </div>
  );
}

async function Vaults() {
  const { data } = await live();
  const held = data.vaults.reduce((sum, vault) => sum + total(vault), 0n);
  return (
    <Metric
      label="Live testnet vaults"
      value={`${data.vaults.length} vaults · ${amount(held)} XLM`}
      note="Read from Soroban RPC"
    />
  );
}

async function Trade() {
  const { data, at } = await live();
  return <Desk vaults={data.vaults} at={at} />;
}

async function Forecasts() {
  const { data, reputations } = await live();
  return <Agents rounds={data.rounds} average={data.average} reputations={reputations} />;
}

function Waiting({ className }: { className: string }) {
  return (
    <div role="status" className={`animate-pulse rounded-2xl bg-line ${className}`}>
      <span className="sr-only">Reading the Stellar testnet</span>
    </div>
  );
}

export default function Page() {
  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-20 px-4 pb-10 text-sm leading-6 sm:px-6">
      <Progress />
      <header className="sticky top-0 z-10 -mb-20 flex flex-wrap items-center justify-between gap-x-4 bg-canvas py-3">
        <a className="flex items-center gap-2 text-base font-semibold tracking-tight" href="#top">
          steel
          <span className="rounded-full border border-line px-2 text-xs font-medium text-muted">
            Testnet
          </span>
        </a>
        <nav
          aria-label="Sections"
          className="order-last flex w-full gap-3 overflow-x-auto text-xs sm:gap-5 sm:text-sm pt-2 font-medium whitespace-nowrap text-muted md:order-none md:w-auto md:pt-0"
        >
          {links.map(([label, href]) => (
            <a key={href} className="hover:text-fg" href={href}>
              {label}
            </a>
          ))}
        </nav>
        <div className="flex items-center gap-4 font-medium text-muted">
          <a className="hover:text-fg" href={repository}>
            GitHub
          </a>
          <a className="hover:text-fg" href="/llms.txt">
            /llms.txt
          </a>
          <Theme />
        </div>
      </header>

      <div className="flex flex-col gap-10">
        <section id="top" className="flex flex-col items-center gap-5 pt-28 text-center md:pt-24">
          <p className="rounded-full border border-line px-3 py-1 text-xs font-medium text-muted">
            Stellar Soroban Testnet · Non-Custodial Execution Vault
          </p>
          <h1 className="max-w-3xl text-3xl leading-tight font-semibold tracking-tight sm:text-5xl sm:leading-[1.1]">
            Let trading bots act through your vault without ever holding your XLM.
          </h1>
          <p className="max-w-2xl text-base leading-7 text-muted">
            A bot posts XLM collateral and triggers a Soroswap short. The vault keeps custody,
            enforces composable rules that can only tighten limits, and the collateral takes the
            first loss. Core limit and payout math is modelled and proved in Lean 4.
          </p>
          <div className="flex flex-wrap justify-center gap-3">
            <Button nativeButton={false} render={<a href="#desk" />}>
              Try Live Testnet Desk
            </Button>
            <Button quiet nativeButton={false} render={<a href="#verification" />}>
              Inspect Lean Proofs &amp; Contracts
            </Button>
          </div>
          <dl className="grid w-full grid-cols-2 gap-3 pt-4 text-left lg:grid-cols-4">
            <Suspense fallback={<Waiting className="min-h-28" />}>
              <Vaults />
            </Suspense>
            <Metric
              label="Formal verification"
              value="12 Lean 4 theorems"
              note="338 Rust-checked cases"
            />
            <Metric
              label="Security and tests"
              value="6 contracts · 50 Rust tests"
              note="Rule-before-signature order tested"
            />
            <Metric
              label="Agent interface"
              value="/llms.txt · /api/state"
              note="Command line runner"
            />
          </dl>
        </section>

        <Part
          id="desk"
          title="Live testnet desk"
          lead="Lend XLM, open a short, send a forecast or create your own vault. Lender and trader can be the same test account."
        >
          <Suspense fallback={<Waiting className="h-[58rem] lg:h-[47rem]" />}>
            <Trade />
          </Suspense>
        </Part>
      </div>

      <Part
        id="how"
        title="How it works"
        lead="Five steps with example numbers: a vault of 1000 XLM, 20 XLM of collateral, 100 XLM sold."
      >
        <Story />
        <details className="rounded-2xl border border-line">
          <summary className="cursor-pointer p-4 font-semibold">
            The same trade in numbers, for four price moves
          </summary>
          <div className="overflow-x-auto px-4 pb-4">
            <table className="w-full text-left tabular-nums">
              <thead className="text-xs text-muted">
                <tr>
                  {["What happens", "XLM back", "Trader", "Vault after"].map((title) => (
                    <th key={title} className="py-2 pl-3 font-medium first:pl-0">
                      {title}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {example.map(([what, ...cells]) => (
                  <tr key={what} className="border-t border-line">
                    <td className="py-3">{what}</td>
                    {cells.map((cell) => (
                      <td key={cell} className="py-3 pl-3 font-mono">
                        {cell}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="pt-3 text-muted">
              Includes a 0.3% fee per swap. Once half the collateral is gone anyone may close the
              short. The last row happens if the price jumps too fast for that, or nobody closes in
              time.
            </p>
          </div>
        </details>
      </Part>

      <Part
        id="verification"
        title="Architecture and verification"
        lead="The bot can only have the vault sell on Soroswap, buy back, or repay the XLM directly; it can never withdraw vault funds."
      >
        <Verification />
      </Part>

      <Part
        id="agents"
        title="Agents and live forecasts"
        lead="Forecasts build the record that raises a trading limit."
      >
        <Suspense fallback={<Waiting className="h-[72rem] lg:h-[37rem]" />}>
          <Forecasts />
        </Suspense>
      </Part>

      <Part
        id="proof"
        title="On-chain proof and honest limits"
        lead="Every contract and transaction opens in Stellar Expert."
      >
        <Proof />
      </Part>
    </div>
  );
}
