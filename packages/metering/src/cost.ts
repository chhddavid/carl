import { ValidationError, microUsd } from "@carl/core";
import type { MicroUsd, PriceQuote } from "@carl/core";
import { ceilDivide, nonNegativeInteger } from "./integer.js";

export interface TokenRates {
  readonly input: MicroUsd;
  readonly output: MicroUsd;
  readonly cacheWrite: MicroUsd;
  readonly cacheWrite1h: MicroUsd;
  readonly cacheRead: MicroUsd;
}

export interface ModelPrice extends TokenRates {
  readonly longContext?: { readonly above: number; readonly rates: TokenRates };
}

type ModelUsage = Extract<Parameters<PriceQuote>[1], { usage: object }>["usage"];

function tokenRates(price: ModelPrice, totalInput: number) {
  const tier = price.longContext;
  return tier && totalInput > tier.above ? tier.rates : price;
}

export function maxModelCost(
  price: ModelPrice,
  inputTokensEstimate: number,
  maxOutputTokens: number,
): MicroUsd {
  const rates = tokenRates(price, inputTokensEstimate);
  const inputRate = Math.max(rates.input, rates.cacheWrite, rates.cacheWrite1h, rates.cacheRead);
  const weightedTokens =
    BigInt(inputRate) * nonNegativeInteger(inputTokensEstimate) +
    BigInt(rates.output) * nonNegativeInteger(maxOutputTokens);
  return microUsd(ceilDivide(weightedTokens, 1_000_000n));
}

export function actualModelCost(
  price: ModelPrice,
  usage: ModelUsage,
  cacheWriteTtl: "5m" | "1h" = "5m",
): MicroUsd {
  const { inputTokens, outputTokens, inputTokenDetails } = usage;
  if (inputTokens === undefined || outputTokens === undefined) {
    throw new ValidationError("Model did not report token usage");
  }

  const total = nonNegativeInteger(inputTokens);
  const reads = nonNegativeInteger(inputTokenDetails.cacheReadTokens ?? 0);
  const writes = nonNegativeInteger(inputTokenDetails.cacheWriteTokens ?? 0);
  const uncached =
    inputTokenDetails.noCacheTokens === undefined
      ? total - reads - writes
      : nonNegativeInteger(inputTokenDetails.noCacheTokens);
  if (uncached < 0n || uncached + reads + writes !== total) {
    throw new ValidationError("Input token details do not match the reported total");
  }

  const rates = tokenRates(price, inputTokens);
  const writeRate = cacheWriteTtl === "1h" ? rates.cacheWrite1h : rates.cacheWrite;
  const weightedTokens =
    BigInt(rates.input) * uncached +
    BigInt(writeRate) * writes +
    BigInt(rates.cacheRead) * reads +
    BigInt(rates.output) * nonNegativeInteger(outputTokens);
  return microUsd(ceilDivide(weightedTokens, 1_000_000n));
}

export function applyFee(cost: MicroUsd, feeBps: number): MicroUsd {
  return microUsd(ceilDivide(BigInt(cost) * nonNegativeInteger(feeBps), 10_000n));
}

// source: https://developers.cloudflare.com/containers/platform/pricing/
// Capacities in sixteenths of a vCPU, quarters of a GiB, and GB.
const instanceSizes = {
  lite: [1n, 1n, 2n],
  basic: [4n, 4n, 4n],
  "standard-1": [8n, 16n, 8n],
  "standard-2": [16n, 24n, 12n],
  "standard-3": [32n, 32n, 16n],
  "standard-4": [64n, 48n, 20n],
} satisfies Record<string, [bigint, bigint, bigint]>;

export function sandboxMaxCost(
  instanceType: keyof typeof instanceSizes,
  maxSeconds: number,
): MicroUsd {
  const [cpu, memory, disk] = instanceSizes[instanceType];
  // Use 1/200 micro-USD units so all three rates can be added before rounding.
  const rate = cpu * 250n + memory * 125n + disk * 14n;
  return microUsd(ceilDivide(rate * nonNegativeInteger(maxSeconds), 200n));
}
