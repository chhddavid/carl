import { ValidationError } from "./errors.js";

declare const microUsdBrand: unique symbol;
export type MicroUsd = number & { readonly [microUsdBrand]: true };
const microsPerDollar = 1_000_000n;

function isMicroUsd(value: number): value is MicroUsd {
  return Number.isSafeInteger(value) && value >= 0;
}

export function microUsd(value: number | bigint): MicroUsd {
  const amount = Number(value);
  if (!isMicroUsd(amount))
    throw new ValidationError("Expected a non-negative safe micro-USD integer");
  return amount;
}

/** Parse decimal dollars exactly, to at most six fractional digits. */
export function usd(value: string | number): MicroUsd {
  const [whole, fraction = ""] = String(value).split(".");
  if (!whole || !/^\d+(?:\.\d{1,6})?$/.test(String(value))) {
    throw new ValidationError("Expected non-negative USD with up to six decimal places");
  }
  return microUsd(BigInt(whole) * microsPerDollar + BigInt(fraction.padEnd(6, "0")));
}

export function addMicroUsd(left: MicroUsd, right: MicroUsd): MicroUsd {
  return microUsd(left + right);
}

export function subtractMicroUsd(left: MicroUsd, right: MicroUsd): MicroUsd {
  return microUsd(left - right);
}

export function formatUsd(amount: MicroUsd): string {
  const micros = BigInt(amount);
  const fraction = (micros % microsPerDollar).toString().padStart(6, "0");
  return `$${(micros / microsPerDollar).toString()}.${fraction.replace(/0{1,4}$/, "")}`;
}

/** Rounds to the nearest cent for reports and admin messages. */
export function formatUsdCents(amount: MicroUsd): string {
  return formatUsd(microUsd(((BigInt(amount) + 5_000n) / 10_000n) * 10_000n));
}
