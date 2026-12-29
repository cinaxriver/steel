import deployment from "../../../deployments/testnet.json";
import { short } from "./rules";

const expert = "https://stellar.expert/explorer/testnet";

const contracts = [
  ["Rounds", deployment.contract, deployment.wasm],
  ["Vault", deployment.vault.contract, deployment.vault.wasm],
  ["Factory", deployment.factory.contract, deployment.factory.wasm],
  ["Rule: named trader", deployment.rule.contract, deployment.rule.wasm],
  ["Rule: forecast gate", deployment.gate.contract, deployment.gate.wasm],
  ["Rule: compose", deployment.compose.contract, deployment.compose.wasm],
];

const limits = [
  "Testnet only. The contracts are not audited.",
  "No external users yet, and no evidence of demand. The roles described here are our intent.",
  "Every transaction below was sent by our own test accounts.",
  "Short only, one position per vault. The next can open 6 rounds after a close.",
  "Lender yield is low in this MVP: lenders are paid only when a short wins.",
  "The promise counts XLM, not dollars. A sharp price jump before anyone closes can cost the vault XLM.",
  "USDC is Soroswap's test token, and its test pool is not tied to the market price.",
  "The Freighter (now Varial) button has not been tried with the real extension.",
  "Rule, gate and compose extend their storage only when a sent transaction calls them.",
  "Lean proves a model of the arithmetic, not the Rust code or the whole protocol.",
];

const findings = "https://github.com/cinaxriver/steel#self-audit-and-known-security-findings";

const sentence = (label: string) =>
  (label[0].toUpperCase() + label.slice(1)).replace("xlm", "XLM").replace("soroswap", "Soroswap");

export function Proof() {
  return (
    <div className="flex flex-col gap-5">
      <div className="overflow-hidden rounded-2xl border border-line">
        <table className="w-full text-left">
          <caption className="border-b border-line p-4 text-left text-base font-semibold">
            6 contracts
          </caption>
          <thead className="text-xs text-muted">
            <tr>
              <th className="px-4 py-2 font-medium">Contract</th>
              <th className="px-4 py-2 font-medium">Address</th>
              <th className="hidden px-4 py-2 font-medium sm:table-cell">Wasm sha256</th>
            </tr>
          </thead>
          <tbody>
            {contracts.map(([name, id, wasm]) => (
              <tr key={id} className="border-t border-line">
                <td className="px-4 py-2">{name}</td>
                <td className="px-4 py-2 font-mono text-xs">
                  <a className="underline" href={`${expert}/contract/${id}`}>
                    {short(id)}
                  </a>
                </td>
                <td className="hidden px-4 py-2 font-mono text-xs text-muted sm:table-cell">
                  {wasm.slice(0, 16)}…
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="overflow-hidden rounded-2xl border border-line">
        <table className="w-full text-left">
          <caption className="border-b border-line p-4 text-left text-base font-semibold">
            {deployment.proof.length} testnet transactions
          </caption>
          <tbody>
            {deployment.proof.map(({ label, tx }) => (
              <tr key={tx} className="border-t border-line first:border-t-0">
                <td className="px-4 py-2">{sentence(label)}</td>
                <td className="px-4 py-2 text-right font-mono text-xs">
                  <a className="underline" href={`${expert}/tx/${tx}`}>
                    {tx.slice(0, 8)}…
                  </a>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex flex-col gap-3 rounded-2xl border border-line p-5">
        <h3 className="text-base font-semibold">Honest limits and scope</h3>
        <ul className="grid list-disc gap-x-8 gap-y-2 pl-4 text-muted lg:grid-cols-2">
          {limits.map((limit) => (
            <li key={limit}>{limit}</li>
          ))}
        </ul>
        <h4 className="border-t border-line pt-3 font-semibold">Pre-mainnet self-audit findings</h4>
        <p className="text-muted">
          Found by reading our own code, not run as attacks: a short seller with a huge offer buying
          XLM may be able to block close and buyout, and nobody is paid to close a losing short.{" "}
          <a className="underline" href={findings}>
            Full list in the README
          </a>
          .
        </p>
        <p className="text-muted">
          For a single owner a smart account policy may be enough. This vault is for pooled lender
          XLM, with the bot&apos;s collateral taking the first loss.
        </p>
      </div>
    </div>
  );
}
