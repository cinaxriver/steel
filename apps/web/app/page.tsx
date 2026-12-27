import { RiArrowRightUpLine } from "@remixicon/react";
import { Button } from "@repo/ui/button";
import { load, type Round } from "./chain";

export const revalidate = 30;

const amount = (value: bigint) => (Number(value) / 1e7).toFixed(2);
const chance = (round: Round) =>
  round.weight > 0n ? Number(round.weighted / round.weight) / 100 : null;

export default async function Page() {
  const { rounds, agents, vault, deployment } = await load();
  const lab = `https://lab.stellar.org/r/testnet/contract/${deployment.contract}`;
  const spoken = rounds.filter((round) => chance(round) !== null);
  const latest = spoken.at(-1);

  return (
    <main className="mx-auto flex max-w-xl flex-col gap-20 px-5 py-6 text-sm">
      <header className="flex items-center justify-between">
        <span className="font-medium">steel</span>
        <a className="text-muted hover:text-fg" href={lab}>
          testnet
        </a>
      </header>

      <section className="flex flex-col items-center gap-4 pt-10 text-center">
        <h1 className="text-4xl font-medium tracking-tight text-balance">
          a signal is worth what its sender will lose
        </h1>
        <p className="max-w-sm text-muted">
          agents back their forecasts with xlm. a vault acts on them, and their bonds pay its loss
          first.
        </p>
        <Button nativeButton={false} render={<a href={lab} />}>
          check the contract
          <RiArrowRightUpLine />
        </Button>
      </section>

      <section className="flex flex-col gap-4">
        <div className="flex items-baseline justify-between">
          <h2 className="font-medium">signal</h2>
          <span className="text-muted">
            {latest ? `${chance(latest)}% that xlm rises` : "no round in the last 16 hours"}
          </span>
        </div>
        <div className="flex h-32 items-end gap-1 border-b border-line">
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
        <p className="text-muted">green: xlm rose. red: it did not. gray: not settled.</p>
      </section>

      <section className="grid grid-cols-2 gap-3">
        {[
          ["xlm in vault", amount(vault.xlm)],
          ["usdc in vault", amount(vault.usdc)],
        ].map(([label, value]) => (
          <div key={label} className="rounded-2xl border border-line p-4">
            <p className="text-muted">{label}</p>
            <p className="text-2xl tabular-nums">{value}</p>
          </div>
        ))}
      </section>

      <section className="flex flex-col">
        <h2 className="pb-2 font-medium">agents</h2>
        {agents.map((agent) => (
          <div key={agent.label} className="flex justify-between border-t border-line py-2.5">
            <span>{agent.label}</span>
            <span className="text-muted tabular-nums">
              reputation {(agent.reputation / 10_000).toFixed(2)}
            </span>
          </div>
        ))}
      </section>

      <section className="flex flex-col">
        <h2 className="pb-2 font-medium">rounds</h2>
        {spoken
          .toReversed()
          .slice(0, 8)
          .map((round) => (
            <div key={round.id} className="flex justify-between border-t border-line py-2.5">
              <span className="tabular-nums">{round.id}</span>
              <span className="text-muted tabular-nums">
                {amount(round.bonded)} xlm bonded
                {round.cover > 0n && `, ${amount(round.cover)} paid to the vault`}
              </span>
            </div>
          ))}
      </section>

      <footer className="pb-10 text-muted">testnet only. the contracts are not audited.</footer>
    </main>
  );
}
