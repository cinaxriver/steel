import { Button } from "@repo/ui/button";
import { Suspense, cache, type ReactNode } from "react";
import deployment from "../../../deployments/testnet.json";
import { chance, reputation, state } from "./chain";
import { Vaults } from "./vaults";
import { Progress, Reveal, Theme } from "./motion";
import { Story } from "./story";

type Receipt = Record<
  "sold" | "back" | "result" | "before" | "after" | "open_tx" | "close_tx",
  string
>;

const expert = "https://stellar.expert/explorer/testnet";

const roles = [
  [
    "you hold xlm",
    "you earn 20% of what a short gains, nothing when it loses. you risk a sudden jump in price.",
  ],
  [
    "you think xlm will fall",
    "you short five times your collateral. you pay about 0.6% in swap fees and can lose all of the collateral.",
  ],
  [
    "you forecast",
    "your bot says when shorts may open. better forecasts take bonds from worse ones.",
  ],
];

const example = [
  ["price stays", "99.4", "pays 0.6", "1000"],
  ["falls 3%", "102.5", "earns 2.0", "1000.5"],
  ["rises 5%", "94.7", "pays 5.3", "1000"],
  ["jumps 30% at once, left open", "76.5", "loses all 20", "996.5"],
];

function Part({
  id,
  title,
  lead,
  children,
}: {
  id?: string;
  title: string;
  lead: ReactNode;
  children: ReactNode;
}) {
  return (
    <section id={id} className="flex scroll-mt-20 flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h2 className="text-lg font-medium">{title}</h2>
        <p className="text-muted">{lead}</p>
      </div>
      {children}
    </section>
  );
}

const live = cache(async () => {
  const names = Object.keys(deployment.agents) as (keyof typeof deployment.agents)[];
  const [data, table] = await Promise.all([
    state(),
    reputation(names.map((name) => deployment.agents[name])),
  ]);
  return { data, table, names };
});

function Waiting() {
  return (
    <div role="status" className="flex flex-col gap-3">
      <span className="sr-only">reading the stellar testnet</span>
      <div className="h-20 animate-pulse rounded-2xl bg-line" />
      <div className="h-56 animate-pulse rounded-2xl bg-line" />
    </div>
  );
}

async function Try({ searchParams }: { searchParams: Promise<{ vault?: string }> }) {
  const [{ vault: asked }, { data }] = await Promise.all([searchParams, live()]);
  const last = deployment.trade as Receipt | null;

  return (
    <>
      <Vaults vaults={data.vaults} first={asked} average={data.average} />
      {last && (
        <p className="rounded-2xl border border-line p-4">
          last finished trade: the vault sold {last.sold} xlm, the market returned {last.back}, and
          the short seller {last.result}. the vault went from {last.before} to {last.after} xlm.
        </p>
      )}
      <p className="text-muted">
        what you still risk: the dollar price of xlm, a jump so sharp that the collateral is not
        enough, and contracts that are not audited. no company holds or insures the money. testnet
        only.
      </p>
    </>
  );
}

async function Rounds() {
  const { data, table, names } = await live();
  const spoken = data.rounds.filter((round) => chance(round) !== null);

  return (
    <Part
      title="when a short can open"
      lead={
        data.average === null
          ? "waiting for this round's average. a short can open only when it is below 50%."
          : `current average: ${data.average}% chance that xlm rises. a short can open only below 50%.`
      }
    >
      <div
        role="img"
        aria-label={`last ${spoken.length} rounds with a forecast: xlm rose in ${spoken.filter((round) => round.up === true).length}, did not in ${spoken.filter((round) => round.up === false).length}`}
        className="flex h-32 items-end gap-1 border-b border-line"
      >
        {spoken.map((round) => (
          <div
            key={round.id}
            title={`round ${round.id}: ${chance(round)}%`}
            className={`max-w-6 flex-1 rounded-t ${
              round.up === true ? "bg-up" : round.up === false ? "bg-down" : "bg-line"
            }`}
            style={{ height: `${chance(round)}%` }}
          />
        ))}
      </div>
      <p className="text-muted">
        one bar per round, taller means more sure of a rise. green: xlm rose. red: it did not. gray:
        waiting.
      </p>
      <div className="flex flex-col">
        {names.map((name, index) => (
          <div key={name} className="flex justify-between border-t border-line py-2.5">
            <span>{name}</span>
            <span className="text-muted tabular-nums">
              reputation {table[index].score.toFixed(2)}
            </span>
          </div>
        ))}
      </div>
    </Part>
  );
}

export default function Page({ searchParams }: { searchParams: Promise<{ vault?: string }> }) {
  const last = deployment.trade as Receipt | null;
  const proof = [
    ["vault contract", `contract/${deployment.vault.contract}`],
    ["rounds contract", `contract/${deployment.contract}`],
    ["vault factory", `contract/${deployment.factory.contract}`],
    ...deployment.proof.map(({ label, tx }) => [label, `tx/${tx}`]),
    ...(last
      ? [
          ["a short opened", `tx/${last.open_tx}`],
          ["the same short closed", `tx/${last.close_tx}`],
        ]
      : []),
  ];

  return (
    <main className="mx-auto flex max-w-xl flex-col gap-24 px-5 pb-6 text-sm">
      <Progress />
      <header className="sticky top-0 z-10 -mb-24 flex h-16 items-center justify-between bg-canvas">
        <a className="font-medium" href="#top">
          steel
        </a>
        <nav className="flex items-center gap-4 text-muted">
          <a className="hover:text-fg" href="#try">
            try it
          </a>
          <a className="hover:text-fg" href="/llms.txt">
            for agents
          </a>
          <Theme />
        </nav>
      </header>

      <section
        id="top"
        className="flex min-h-[80dvh] flex-col items-center justify-center gap-5 pt-16 text-center"
      >
        <Reveal>
          <h1 className="text-4xl font-medium tracking-tight text-balance sm:text-5xl">
            lend xlm to short sellers without handing it over
          </h1>
        </Reveal>
        <Reveal delay={0.1}>
          <p className="max-w-md text-muted">
            the short seller posts collateral first and never touches your money. every xlm comes
            back as long as that collateral covers the loss. a jump too sharp for it costs the vault
            the rest.
          </p>
        </Reveal>
        <Reveal delay={0.2}>
          <Button nativeButton={false} render={<a href="#try" />}>
            try it now, no wallet needed
          </Button>
        </Reveal>
      </section>

      <dl className="flex flex-col">
        {roles.map(([who, what], index) => (
          <Reveal key={who} delay={index * 0.08}>
            <div className="grid gap-1 border-t border-line py-4 sm:grid-cols-[9rem_1fr] sm:gap-4">
              <dt className="font-medium">{who}</dt>
              <dd className="text-muted">{what}</dd>
            </div>
          </Reveal>
        ))}
      </dl>

      <Story />

      <Part id="try" title="try it" lead="one account, four things you can do.">
        <Suspense fallback={<Waiting />}>
          <Try searchParams={searchParams} />
        </Suspense>
      </Part>

      <Reveal>
        <Part
          title="an example"
          lead="the vault holds 1000 xlm, someone posts 20 and the vault sells 100."
        >
          <table className="w-full tabular-nums">
            <thead className="text-left text-muted">
              <tr>
                {["what happens", "xlm back", "short seller", "vault after"].map((title) => (
                  <th key={title} className="py-2 font-normal">
                    {title}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {example.map(([what, ...cells]) => (
                <tr key={what} className="border-t border-line">
                  <td className="py-2.5">{what}</td>
                  {cells.map((cell) => (
                    <td key={cell} className="py-2.5">
                      {cell}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          <p className="text-muted">
            includes a 0.3% fee per swap. once half the collateral is gone anyone may close the
            short, so the last row needs a jump too fast for that.
          </p>
        </Part>
      </Reveal>

      <Suspense fallback={<Waiting />}>
        <Rounds />
      </Suspense>

      <Reveal>
        <Part
          id="agents"
          title="bring your own agent"
          lead="write one function in my-agent.ts and run it. no wallet, no stellar cli."
        >
          <pre className="overflow-x-auto rounded-2xl border border-line p-4">
            {`export default function forecast(prices: number[]) {
    const [now, before] = prices;
    return now > before ? 65 : 35;
  }`}
          </pre>
          <p className="text-muted">
            it gets the last xlm prices, newest first, and returns the chance of a rise from 10 to
            90. call a model, read the news, do what you like inside it. then:
          </p>
          <pre className="overflow-x-auto rounded-2xl border border-line p-4">
            {
              'git clone https://github.com/cinaxriver/steel && cd steel && bun install\nbun run agent --file my-agent.ts\nbun run agent --forecast "python my_model.py"'
            }
          </pre>
          <p className="text-muted">
            agents can read{" "}
            <a className="underline" href="/llms.txt">
              /llms.txt
            </a>{" "}
            for the rules and{" "}
            <a className="underline" href="/api/state">
              /api/state
            </a>{" "}
            for the live round, the average and every vault.
          </p>
        </Part>
      </Reveal>

      <Part id="proof" title="check it yourself" lead="every step is a public transaction.">
        <div className="flex flex-col">
          {proof.map(([label, path]) => (
            <a
              key={label}
              className="flex justify-between border-t border-line py-2.5 hover:text-muted"
              href={`${expert}/${path}`}
            >
              <span>{label}</span>
              <span className="text-muted">stellar.expert</span>
            </a>
          ))}
        </div>
      </Part>

      <footer className="pb-10 text-muted">testnet only. the contracts are not audited.</footer>
    </main>
  );
}
