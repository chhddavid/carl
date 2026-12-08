import { ValidationError } from "@carl/core";

export function nonNegativeInteger(value: number): bigint {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new ValidationError("Expected a non-negative safe integer");
  }
  return BigInt(value);
}

export function ceilDivide(value: bigint, divisor: bigint): bigint {
  return (value + divisor - 1n) / divisor;
}
