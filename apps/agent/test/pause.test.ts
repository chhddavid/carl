import { ProviderBusyError } from "@carl/core";
import { expect, it } from "vitest";
import { asCapacityError } from "../src/code-workspace.js";
import { carlPaused } from "../src/pause.js";

it.each([
  [undefined, false],
  ["", false],
  ["0", false],
  ["false", false],
  ["1", true],
  [" true ", true],
  ["ON", true],
])("CARL_PAUSED=%j pauses Carl: %s", (value, paused) => {
  expect(carlPaused({ CARL_PAUSED: value })).toBe(paused);
});

it.each([
  "There is no Container instance available at this time.",
  "Maximum number of running container instances exceeded",
  "Account container capacity reached",
])("treats %j as a full container pool", (message) => {
  expect(asCapacityError(new Error(message))).toBeInstanceOf(ProviderBusyError);
});

it("leaves other sandbox errors alone", () => {
  const error = new Error("Code sandbox image is missing.");
  expect(asCapacityError(error)).toBe(error);
});
