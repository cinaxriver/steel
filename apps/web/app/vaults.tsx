import deployment from "../../../deployments/testnet.json";
import { amount, ceiling, restingMinutes, smallest, type Vault } from "./chain";
import { ruleName, short } from "./rules";

export const vaultName = (vault: Vault) =>
  vault.address === deployment.vault.contract ? "Main vault" : `Vault ${vault.address.slice(0, 4)}`;

export const total = (vault: Vault) => vault.xlm + (vault.trade?.sold ?? 0n);

export function status(vault: Vault, limit: bigint | undefined, now: number) {
  const minutes = restingMinutes(vault, now);
  if (vault.trade) return { label: "Short Open", tone: "text-usdc", ready: false };
  if (minutes > 0) return { label: `Resting (${minutes} min)`, tone: "text-coin", ready: false };
  if (vault.xlm === 0n) return { label: "Empty", tone: "text-muted", ready: false };
  if (vault.rule && limit === undefined) {
    return { label: "Rule applies", tone: "text-muted", ready: false };
  }
  if ((limit ?? ceiling(vault) / 4n) < smallest(vault)) {
    const label = vault.rule ? "Blocked by rule" : "Too small";
    return { label, tone: "text-down", ready: false };
  }
  return { label: "Ready to Short", tone: "text-up", ready: true };
}

export function VaultList({
  vaults,
  selected,
  limits,
  now,
  onSelect,
}: {
  vaults: Vault[];
  selected: string;
  limits: Record<string, bigint>;
  now: number;
  onSelect: (address: string) => void;
}) {
  return (
    <div className="flex flex-col gap-2">
      <h3 className="text-xs font-semibold tracking-wide text-muted">Vaults</h3>
      <div className="flex gap-2 overflow-x-auto p-1 lg:flex-col lg:overflow-visible lg:p-0">
        {vaults.map((vault) => {
          const { label, tone } = status(vault, limits[vault.address], now);
          return (
            <button
              key={vault.address}
              aria-pressed={vault.address === selected}
              onClick={() => onSelect(vault.address)}
              className={`flex w-72 shrink-0 cursor-pointer flex-col lg:w-auto gap-2 rounded-2xl border p-4 text-left ${vault.address === selected ? "border-fg" : "border-line hover:border-muted"}`}
            >
              <span className="flex items-center justify-between gap-2">
                <span className="font-semibold whitespace-nowrap">
                  {vaultName(vault)}{" "}
                  <span className="font-mono text-xs font-normal text-muted">
                    {short(vault.address)}
                  </span>
                </span>
                <span
                  className={`shrink-0 rounded-full border border-current px-2 text-xs font-medium ${tone}`}
                >
                  {label}
                </span>
              </span>
              <span className="font-mono text-xs text-muted tabular-nums">
                {amount(total(vault))} XLM · cap {vault.cap}% · {vault.term / 3600}{" "}
                {vault.term === 3600 ? "hour" : "hours"}
              </span>
              <span className="text-xs text-muted">{ruleName(vault.rule)}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
