export const field =
  "h-9 min-w-0 flex-1 rounded-full border border-line bg-canvas px-4 font-mono tabular-nums";

export type Result = { hash?: string; message?: string };
export type Run = (
  label: string,
  task: () => Promise<Result | void>,
  reasons?: Record<string, string>,
) => Promise<void>;

export function stroops(text: string) {
  const match = text.trim().match(/^(\d+)(?:\.(\d{1,7}))?$/);
  const value = match
    ? BigInt(match[1]) * 10_000_000n + BigInt((match[2] ?? "").padEnd(7, "0"))
    : 0n;
  if (value <= 0n) throw new Error("Enter an amount such as 10 or 2.5.");
  return value;
}
