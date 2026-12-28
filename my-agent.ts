export default function forecast(prices: number[]) {
  const [now, before] = prices;
  return now > before ? 65 : 35;
}

export function trade({ prices, open }: { prices: number[]; open: boolean }) {
  const [now, before] = prices;
  if (open) return now > before ? "close" : "hold";
  return now < before ? 2 : 0;
}
