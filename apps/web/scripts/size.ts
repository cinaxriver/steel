export function bondFor(percent: number, wanted: number | undefined, cap: number, least: bigint) {
  const sure = 1 + Math.floor(Math.abs(percent - 50) / 10);
  const bond = Math.min(wanted ?? sure, cap);
  const stroops = BigInt(Math.round((bond || 0) * 1e7));
  return stroops > least ? stroops : least;
}

export function collateralFor(wanted: number, most: number, limit: bigint) {
  return Math.max(0, Math.min(wanted, most, Math.ceil(Number(limit) / 5) / 1e7));
}
