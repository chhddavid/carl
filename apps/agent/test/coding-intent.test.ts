import { memberId, workspaceId } from "@carl/core";
import type { InboundMessage } from "@carl/core";
import { expect, it } from "vitest";
import { startsCodingTask } from "../src/thread-agent.js";

const link = "https://github.com/acme/app/issues/12";
const message = (trigger: InboundMessage["trigger"]): InboundMessage => ({
  workspaceId: workspaceId.parse("T_team"),
  channelId: "C_room",
  threadTs: "1.1",
  messageTs: "1.2",
  userId: memberId.parse("U_member"),
  eventId: "Ev_1",
  text: "",
  ...(trigger && { trigger }),
});

it.each([
  ["mention", `fix ${link}`, true],
  ["mention", `Can you open a PR for ${link}?`, true],
  ["direct", `please investigate ${link}`, true],
  ["mention", `review ${link}`, true],
  ["mention", `thoughts on ${link}?`, false],
  ["direct", `see ${link}`, false],
  ["follow-up", `fix ${link}`, false],
  [undefined, `fix ${link}`, false],
] as const)("%s message %j starts a coding task: %s", (trigger, text, expected) => {
  expect(startsCodingTask({ text, trigger: { ...message(trigger), text } })).toBe(expected);
});

it("lets an approved scheduled prompt with a coding verb start one", () => {
  expect(startsCodingTask({ text: `fix ${link}`, prompt: `fix ${link}` })).toBe(true);
  expect(startsCodingTask({ text: link, prompt: link })).toBe(false);
});
