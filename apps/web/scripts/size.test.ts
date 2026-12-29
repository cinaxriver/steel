import { expect, test } from "bun:test";
import forecast, { trade } from "../../../my-agent";
import { encode } from "../app/chain";
import { bondFor, collateralFor } from "./size";

const bond = (percent: number, wanted?: number, cap = 5) =>
  bondFor(percent, wanted, cap, 10_000_000n);

test("the bond grows with the distance from 50", () => {
  expect([50, 59, 60, 35, 75, 90, 10].map((percent) => bond(percent))).toEqual(
    [1, 1, 2, 2, 3, 5, 5].map((xlm) => BigInt(xlm) * 10_000_000n),
  );
});

test("the cap and the smallest bond hold", () => {
  expect(bond(90, undefined, 2)).toBe(20_000_000n);
  expect(bond(50, 3)).toBe(30_000_000n);
  expect(bond(90, 0)).toBe(10_000_000n);
});

test("a bigger move means a surer forecast", () => {
  expect(forecast([100, 100])).toBe(50);
  expect(forecast([100.5, 100])).toBeGreaterThan(forecast([100.1, 100]));
  expect(forecast([99.5, 100])).toBeLessThan(forecast([99.9, 100]));
  expect([forecast([120, 100]), forecast([80, 100])]).toEqual([90, 10]);
});

test("a bigger fall means more collateral", () => {
  const post = (now: number) => Number(trade({ prices: [now, 100], open: false }));
  expect(post(100.5)).toBe(0);
  expect(post(99.9)).toBeGreaterThan(0);
  expect(post(99.5)).toBeGreaterThan(post(99.9));
  expect(post(90)).toBe(4);
  expect(trade({ prices: [101, 100], open: true })).toBe("close");
});

test("collateral is clipped to the flag and to a fifth of the limit", () => {
  expect(collateralFor(3, 4, 50_000_000n)).toBe(1);
  expect(collateralFor(0.6, 4, 50_000_000n)).toBe(0.6);
  expect(collateralFor(3, 0.5, 50_000_000n)).toBe(0.5);
  expect(collateralFor(3, 4, 0n)).toBe(0);
});

test("big integers leave the state route as text", () => {
  expect(encode({ xlm: 1_000_000_000n, up: null })).toBe('{"xlm":"1000000000","up":null}');
});
