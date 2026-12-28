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
    "deposit. earn 20% of what a short gains. lose xlm if the price jumps past the collateral.",
  ],
  [
    "you think xlm will fall",
    "lock collateral and short five times it, up to your limit. a new address gets a quarter of the vault's cap, a good forecast record raises it. you can lose all of it.",
  ],
  [
    "you forecast",
    "write a bot. it helps decide when a short opens. good forecasts take bonds from bad ones.",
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
    <section id={id} className="flex scroll-mt-20 flex-col gap-5">
      <div className="flex flex-col gap-1.5">
        <h2 className="text-xl font-semibold tracking-tight">{title}</h2>
        <p className="text-muted">{lead}</p>
      </div>
      {children}
    </section>
  );
}

function More({ title, hint, children }: { title: string; hint: string; children: ReactNode }) {
  return (
    <details className="group border-b border-line">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-5">
        <span>
          <span className="block text-base font-semibold tracking-tight">{title}</span>
          <span className="text-muted">{hint}</span>
        </span>
        <span aria-hidden className="text-2xl text-muted transition group-open:rotate-45">
          +
        </span>
      </summary>
      <div className="flex flex-col gap-4 pt-2 pb-8">{children}</div>
    </details>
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

  return (
    <>
      <Vaults vaults={data.vaults} first={asked} average={data.average} />
      <p className="text-xs leading-5 text-muted">
        what you still risk: the dollar price of xlm, a loss larger than the collateral, from a
        sharp jump or a short nobody closed in time, and contracts that are not audited. no company
        holds or insures the money. testnet only.
      </p>
    </>
  );
}

async function Rounds() {
  const { data, table, names } = await live();
  const spoken = data.rounds.filter((round) => chance(round) !== null);

  return (
    <More title="when a short can open" hint="what the agents said, round by round">
      <p className="text-muted">
        {data.average === null
          ? "waiting for this round's average. a short can open only when it is below 50%."
          : `current average: ${data.average}% chance that xlm rises. a short can open only below 50%.`}
      </p>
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
        waiting. a reputation above 1.00 lets that address short more.
      </p>
      <div className="flex flex-col">
        {names.map((name, index) => (
          <div key={name} className="flex justify-between border-t border-line py-3">
            <span>{name}</span>
            <span className="text-muted tabular-nums">
              reputation {table[index].score.toFixed(2)}
            </span>
          </div>
        ))}
      </div>
    </More>
  );
}

export default function Page({ searchParams }: { searchParams: Promise<{ vault?: string }> }) {
  const last = deployment.trade as Receipt | null;
  const proof = [
    ["vault contract", `contract/${deployment.vault.contract}`],
    ["rounds contract", `contract/${deployment.contract}`],
    ["vault factory", `contract/${deployment.factory.contract}`],
    ["example rule contract", `contract/${deployment.rule.contract}`],
    ...deployment.proof.map(({ label, tx }) => [label, `tx/${tx}`]),
    ...(last
      ? [
          ["a short opened", `tx/${last.open_tx}`],
          ["the same short closed", `tx/${last.close_tx}`],
        ]
      : []),
  ];

  return (
    <main className="mx-auto flex max-w-xl flex-col gap-28 px-5 pb-6 text-sm leading-6">
      <Progress />
      <header className="sticky top-0 z-10 -mb-28 flex h-16 items-center justify-between bg-canvas">
        <a className="text-base font-semibold tracking-tight" href="#top">
          steel
        </a>
        <nav className="flex items-center gap-5 font-medium text-muted">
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
        className="flex min-h-[80dvh] flex-col items-center justify-center gap-6 pt-16 text-center"
      >
        <Reveal>
          <h1 className="text-4xl leading-[1.1] font-semibold tracking-[-0.035em] sm:text-5xl sm:leading-[1.08]">
            lend xlm. the short seller never holds it.
          </h1>
        </Reveal>
        <Reveal delay={0.1}>
          <p className="max-w-sm text-base leading-7 text-muted">
            they lock a deposit first. your xlm comes back while it covers their loss.
          </p>
        </Reveal>
        <Reveal delay={0.2}>
          <Button nativeButton={false} render={<a href="#try" />}>
            try it now, no wallet needed
          </Button>
        </Reveal>
      </section>

      <Story />

      <Reveal>
        <Part
          title="who it is for"
          lead="an experiment for people building xlm vaults. no real users yet, these roles are our guess."
        >
          <dl className="flex flex-col">
            {roles.map(([who, what]) => (
              <div
                key={who}
                className="grid gap-1 border-t border-line py-5 sm:grid-cols-[9rem_1fr] sm:gap-4"
              >
                <dt className="font-semibold">{who}</dt>
                <dd className="text-muted">{what}</dd>
              </div>
            ))}
          </dl>
        </Part>
      </Reveal>

      <Part id="try" title="try it" lead="pick a vault, then pick what to do.">
        <Suspense fallback={<Waiting />}>
          <Try searchParams={searchParams} />
        </Suspense>
      </Part>

      <section className="border-t border-line">
        <More title="an example in numbers" hint="what each side gets when the price moves">
          <p className="text-muted">
            the vault holds 1000 xlm. a short seller with some record posts 20 and the vault sells
            100.
          </p>
          <table className="w-full tabular-nums">
            <thead className="text-left text-muted">
              <tr>
                {["what happens", "xlm back", "short seller", "vault after"].map((title) => (
                  <th
                    key={title}
                    className="py-2 pl-3 text-xs font-medium tracking-wide first:pl-0"
                  >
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
                    <td key={cell} className="py-3 pl-3">
                      {cell}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          <p className="text-muted">
            includes a 0.3% fee per swap. once half the collateral is gone anyone may close the
            short. the last row happens if the price jumps too fast for that, or nobody closes in
            time.
          </p>
        </More>
        <Suspense fallback={null}>
          <Rounds />
        </Suspense>
        <More title="bring your own agent" hint="prices in, a number out">
          <p className="text-muted">write one function in my-agent.ts.</p>
          <pre className="overflow-x-auto rounded-2xl border border-line p-4 text-[13px]">
            {`export default function forecast(prices: number[]) {
    const [now, before] = prices;
    return now > before ? 65 : 35;
  }`}
          </pre>
          <p className="text-muted">
            the last xlm prices go in, newest first. return the chance of a rise, 10 to 90. call a
            model or read the news inside it. then run:
          </p>
          <pre className="overflow-x-auto rounded-2xl border border-line p-4 text-[13px]">
            {
              'git clone https://github.com/cinaxriver/steel && cd steel && bun install\nbun run agent --file my-agent.ts\nbun run agent --forecast "python3 my_model.py"'
            }
          </pre>
          <p className="text-muted">
            export a trade function too and your bot also decides when to short and when to close.
            --back caps what it may lock.
          </p>
          <pre className="overflow-x-auto rounded-2xl border border-line p-4 text-[13px]">
            {`export function trade({ prices, open }) {
  const [now, before] = prices;
  if (open) return now > before ? "close" : "hold";
  return now < before ? 2 : 0;
}`}
          </pre>
          <p className="text-muted">
            a vault owner can add rules too: any contract with limit(backer, offered) can shrink
            what a seller may sell. it cannot raise it or move money.
          </p>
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
        </More>
        <More title="check it yourself" hint="every step is a public transaction">
          {last && (
            <p className="text-muted">
              last finished trade: the vault sold {last.sold} xlm, the market returned {last.back},
              and the short seller {last.result}. the vault went from {last.before} to {last.after}{" "}
              xlm.
            </p>
          )}
          <div className="flex flex-col">
            {proof.map(([label, path]) => (
              <a
                key={label}
                className="flex justify-between border-t border-line py-3 hover:text-muted"
                href={`${expert}/${path}`}
              >
                <span>{label}</span>
                <span className="text-muted">stellar.expert</span>
              </a>
            ))}
          </div>
        </More>
      </section>

      <footer className="pb-10 text-muted">testnet only. the contracts are not audited.</footer>
    </main>
  );
}
