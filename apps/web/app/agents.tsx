import deployment from "../../../deployments/testnet.json";
import { Copy } from "./copy";
import { chance, type Round } from "./chain";

const example = `export default function forecast(prices: number[]) {
  const [now, before] = prices;
  const percent = Math.round(50 + (now / before - 1) * 5_000);
  return Math.min(90, Math.max(10, percent));
}`;

const commands = [
  ["Run three sample bots and one trader", "bun run agents --rounds 1"],
  ["Run your own forecast", "bun run agent --file my-agent.ts"],
];

export function Agents({
  rounds,
  average,
  reputations,
}: {
  rounds: Round[];
  average: number | null;
  reputations: { name: string; score: number }[];
}) {
  const spoken = rounds.filter((round) => chance(round) !== null);
  const rose = spoken.filter((round) => round.up === true).length;
  const fell = spoken.filter((round) => round.up === false).length;

  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <div className="flex min-w-0 flex-col gap-4 rounded-2xl border border-line p-5">
        <h3 className="text-base font-semibold">Live forecasts</h3>
        <p className="text-muted">
          {average === null
            ? "No average for the gate round yet."
            : `Gate average: ${average}% chance that XLM rises.`}
        </p>
        {spoken.length === 0 ? (
          <p className="rounded-xl border border-dashed border-line p-8 text-center text-muted">
            No forecasts in the last 4 hours. Run an agent or send one from the desk.
          </p>
        ) : (
          <div className="flex gap-2">
            <div className="flex h-40 flex-col justify-between font-mono text-xs leading-none text-muted">
              <span>100%</span>
              <span>50%</span>
              <span>0%</span>
            </div>
            <div
              role="img"
              aria-label={`${spoken.length} rounds with a forecast: XLM rose in ${rose}, did not in ${fell}`}
              className="relative flex h-40 min-w-0 flex-1 items-end gap-1 border-b border-line"
            >
              <span className="absolute inset-x-0 top-0 border-t border-line" />
              <span className="absolute inset-x-0 top-1/2 z-10 border-t border-dashed border-muted" />
              {spoken.map((round) => (
                <div
                  key={round.id}
                  title={`Round ${round.id}: ${chance(round)}% chance of a rise`}
                  className={`max-w-6 flex-1 rounded-t ${
                    round.up === true ? "bg-up" : round.up === false ? "bg-down" : "bg-muted"
                  }`}
                  style={{ height: `${chance(round)}%` }}
                />
              ))}
            </div>
          </div>
        )}
        <p className="text-xs text-muted">
          One bar per round; height is the forecast chance of a rise. Green: XLM rose. Red: it did
          not. Gray: waiting.
        </p>
        <dl>
          {reputations.map(({ name, score }) => (
            <div key={name} className="flex justify-between border-t border-line py-2">
              <dt>Sample agent: {name}</dt>
              <dd className="font-mono tabular-nums">reputation {score.toFixed(2)}</dd>
            </div>
          ))}
        </dl>
      </div>
      <div className="flex min-w-0 flex-col gap-4 rounded-2xl border border-line p-5">
        <h3 className="text-base font-semibold">Bring your own bot</h3>
        <p className="text-muted">
          Write one function. Prices go in, newest first; return the chance of a rise, 10 to 90. The
          script bonds 1 XLM, plus 1 for every 10 points away from 50, up to 5.
        </p>
        <pre className="overflow-x-auto rounded-xl border border-line p-4 font-mono text-xs">
          {example}
        </pre>
        {commands.map(([label, command]) => (
          <div key={command} className="flex flex-col gap-1">
            <span className="font-medium">{label}</span>
            <span className="flex items-center gap-2">
              <code className="min-w-0 flex-1 overflow-x-auto rounded-xl border border-line px-3 py-2 font-mono text-xs whitespace-nowrap">
                {command}
              </code>
              <Copy text={command} />
            </span>
          </div>
        ))}
        <p className="text-xs text-muted">
          Clone the repository and run bun install first. The script makes and funds its own testnet
          key. The first transaction can take 5 minutes, and a one-round run about 20.
        </p>
        <p className="flex flex-wrap gap-4 font-mono text-xs">
          <a className="underline" href="/llms.txt">
            /llms.txt
          </a>
          <a className="underline" href="/api/state">
            /api/state
          </a>
          <a className="underline" href="https://github.com/cinaxriver/steel">
            GitHub
          </a>
        </p>
        <p className="font-mono text-xs break-all text-muted">Rounds {deployment.contract}</p>
      </div>
    </div>
  );
}
