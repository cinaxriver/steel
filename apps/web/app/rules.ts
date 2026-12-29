import deployment from "../../../deployments/testnet.json";

export const presets = [
  {
    key: "none",
    option: "No rule",
    name: "No rule",
    address: "",
    about: "Anyone who posts collateral can short, up to their limit.",
  },
  {
    key: "gate",
    option: "Forecast gate (<50% signal)",
    name: "Forecast gate (<50%)",
    address: deployment.gate.contract,
    about:
      "Shorts open only while the average forecast from two rounds ago is below 50%. With no forecast, every limit is 0.",
  },
  {
    key: "named",
    option: "Named trader rule",
    name: "Named trader rule",
    address: deployment.rule.contract,
    about: "Only one fixed test address may short. Your own account gets a limit of 0.",
  },
  {
    key: "composed",
    option: "Composed (Trader + Gate)",
    name: "Composed: Trader + Gate",
    address: deployment.compose.contract,
    about: "Both rules must allow the short. Your own account gets a limit of 0.",
  },
];

export const short = (value: string) => `${value.slice(0, 4)}…${value.slice(-4)}`;

export const ruleName = (rule: string | null) =>
  presets.find((preset) => preset.address === (rule ?? ""))?.name ??
  `Custom rule (${short(rule!)})`;
