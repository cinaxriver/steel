export default function forecast(prices: number[]) {
  const [now, before] = prices;
  const percent = Math.round(50 + (now / before - 1) * 5_000);
  return Math.min(90, Math.max(10, percent));
}

export function trade({ prices, open }: { prices: number[]; open: boolean }) {
  const [now, before] = prices;
  if (open) return now > before ? "close" : "hold";
  const fall = 1 - now / before;
  return fall > 0 ? Math.min(4, Math.round((0.4 + fall * 400) * 100) / 100) : 0;
}
