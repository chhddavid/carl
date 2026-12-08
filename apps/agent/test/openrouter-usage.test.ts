import { expect, it } from "vitest";
import { correctUsage } from "../src/wiring/openrouter-usage.js";

function usage(total?: number, noCache?: number, cacheRead?: number, cacheWrite?: number) {
  return { inputTokens: { total, noCache, cacheRead, cacheWrite }, outputTokens: { total: 3 } };
}

it("subtracts cache writes the provider left in noCache", () => {
  expect(correctUsage(usage(100, 70, 30, 20))).toEqual(usage(100, 50, 30, 20));
  expect(correctUsage(usage(100, 100, undefined, 20))).toEqual(usage(100, 80, undefined, 20));
});

it.each([
  ["no writes", usage(100, 70, 30, 0)],
  ["unknown writes", usage(100, 70, 30, undefined)],
  ["already corrected", usage(100, 50, 30, 20)],
  ["writes above the total", usage(100, 70, 30, 80)],
  ["no total", usage(undefined, 70, 30, 20)],
  ["no noCache", usage(100, undefined, 30, 20)],
])("leaves usage unchanged with %s", (_name, input) => {
  expect(correctUsage(input)).toBe(input);
});
