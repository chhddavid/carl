import { microUsd } from "@carl/core";
import { expect, it } from "vitest";
import { balanceUsd } from "../src/money-format.js";

it("shows a balance to the cent, rounded down", () => {
  expect(balanceUsd(microUsd(12_345_678))).toBe("$12.34");
  expect(balanceUsd(microUsd(9_999))).toBe("$0.00");
  expect(balanceUsd(microUsd(39_000_000))).toBe("$39.00");
  expect(balanceUsd(microUsd(0))).toBe("$0.00");
});
