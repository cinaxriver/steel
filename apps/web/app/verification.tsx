const cards = [
  {
    title: "Composable monotonic rules",
    points: [
      "A vault can carry a rule contract: any contract with limit(backer, offered).",
      "A rule can only tighten a limit, never raise it. A rule that fails counts as 0 (fail-closed).",
      "Compose joins up to 8 rules in order.",
      "Withdraw, close, repay and buyout never ask a rule.",
    ],
  },
  {
    title: "Auth-order security",
    points: [
      "open() calls the rule's limit() first and only then asks the trader to sign (require_auth).",
      "So a call made inside a rule is not part of what the trader signs.",
      "A Rust test with a thief rule checks that it cannot move the trader's XLM; it fails if the order is swapped.",
      "This is unit test evidence. No wallet attack was tried on testnet.",
    ],
  },
  {
    title: "Lean 4 to Rust bridge",
    points: [
      "12 Lean 4 theorems, no sorry, cover the limit, the payout and rule chains.",
      "Lean writes 338 generated cases; a Rust unit test reproduces each one on the contract code, with a mocked oracle, pool and record.",
      "50 cargo tests and 6 script tests.",
      "Not modelled: swaps, the oracle, token transfers, signatures, time, shares, buyout, forecast scoring and storage expiry.",
    ],
  },
];

export function Verification() {
  return (
    <div className="grid gap-5 lg:grid-cols-3">
      {cards.map(({ title, points }) => (
        <div key={title} className="flex flex-col gap-3 rounded-2xl border border-line p-5">
          <h3 className="text-base font-semibold">{title}</h3>
          <ul className="flex list-disc flex-col gap-2 pl-4 text-muted">
            {points.map((point) => (
              <li key={point}>{point}</li>
            ))}
          </ul>
        </div>
      ))}
      <p className="flex flex-wrap gap-4 font-mono text-xs lg:col-span-3">
        {[
          ["lean/steel.lean", "blob/main/lean/steel.lean"],
          ["lean/cases.csv", "blob/main/lean/cases.csv"],
          ["contracts/", "tree/main/contracts"],
        ].map(([label, path]) => (
          <a key={label} className="underline" href={`https://github.com/cinaxriver/steel/${path}`}>
            {label}
          </a>
        ))}
      </p>
    </div>
  );
}
