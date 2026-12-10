import { expect, it } from "vitest";
import { PLAN_GRACE_MS, planGraceEnds } from "../src/plan-grace.js";

const launch = 1_000_000;

it("gives a workspace installed before the launch 30 days from the launch", () => {
  expect(planGraceEnds(launch, launch - 1, launch)).toBe(launch + PLAN_GRACE_MS);
  expect(planGraceEnds(launch, 0, launch + PLAN_GRACE_MS - 1)).toBe(launch + PLAN_GRACE_MS);
});

it("gives nothing after the window, to a later install, or with no launch date", () => {
  expect(planGraceEnds(launch, 0, launch + PLAN_GRACE_MS)).toBeUndefined();
  expect(planGraceEnds(launch, launch, launch)).toBeUndefined();
  expect(planGraceEnds(launch, launch + 5, launch + 5)).toBeUndefined();
  expect(planGraceEnds(undefined, 0, launch)).toBeUndefined();
});
