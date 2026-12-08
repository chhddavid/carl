import { expect, it } from "vitest";
import { planStreamWrite, takeMarkdown } from "./stream-plan.js";

it("includes the whole last character without exceeding the limit", () => {
  expect(planStreamWrite(0, 1, 11_997, "😀xy")).toEqual({ part: "😀x", rest: "y", expired: false });
  expect(planStreamWrite(0, 1, 12_000, "a")).toEqual({ part: "", rest: "a", expired: false });
  expect(takeMarkdown("a".repeat(12_001))).toEqual({ part: "a".repeat(12_000), rest: "a" });
});

it("stops accepting text exactly ten minutes from start", () => {
  expect(planStreamWrite(50, 600_049, 0, "a")).toEqual({ part: "a", rest: "", expired: false });
  expect(planStreamWrite(50, 600_050, 0, "a")).toEqual({ part: "", rest: "a", expired: true });
});
