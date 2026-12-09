import { inboundMessage, memberId, workspaceId } from "@carl/core";
import type { MemberId } from "@carl/core";
import { expect, it, vi } from "vitest";
import { instructionsCommand } from "../src/instructions-commands.js";

const team = workspaceId.parse("T_INSTRUCT");
const admin = memberId.parse("U_ADMIN");
const member = memberId.parse("U_MEMBER");

function message(text: string, userId: MemberId = admin, trigger = "mention") {
  return inboundMessage.parse({
    workspaceId: team,
    channelId: "C1",
    threadTs: "1.1",
    messageTs: "1.1",
    eventId: "Ev1",
    userId,
    text: `<@U_CARL> ${text}`,
    trigger,
  });
}

function store(current?: string) {
  const saved: { text: string; setBy: string }[] = [];
  const stub = {
    workspaceInstructions: vi.fn(() => Promise.resolve(current)),
    setWorkspaceInstructions: vi.fn((change: { text: string; setBy: string }) => {
      saved.push({ text: change.text, setBy: change.setBy });
      return Promise.resolve();
    }),
  };
  const deps = {
    store: () => Promise.resolve(stub),
    isAdmin: (who: MemberId) => Promise.resolve(who === admin),
  };
  return { deps, saved };
}

it("shows the saved instructions to anyone, escaped", async () => {
  const { deps } = store("Ping <!here> before deploys.");
  expect(await instructionsCommand(message("instructions", member), deps)).toBe(
    "Carl follows these workspace instructions:\n>>>Ping &lt;!here&gt; before deploys.",
  );
});

it("says how to add instructions when there are none", async () => {
  const { deps } = store();
  expect(await instructionsCommand(message("Instructions"), deps)).toMatch(
    /^This workspace has no instructions yet\. Use `instructions`/,
  );
});

it("lets admins set and clear them, keeping line breaks", async () => {
  const { deps, saved } = store();
  expect(
    await instructionsCommand(message("instructions set Be brief.\nUse UK English."), deps),
  ).toContain("Saved.");
  expect(await instructionsCommand(message("instructions clear"), deps)).toBe(
    "Removed the workspace instructions.",
  );
  expect(saved).toEqual([
    { text: "Be brief.\nUse UK English.", setBy: admin },
    { text: "", setBy: admin },
  ]);
});

it("refuses members and over-long text without saving", async () => {
  const { deps, saved } = store();
  expect(await instructionsCommand(message("instructions set Be rude.", member), deps)).toBe(
    "Only workspace admins and owners can change the workspace instructions.",
  );
  expect(await instructionsCommand(message(`instructions set ${"a".repeat(4_001)}`), deps)).toBe(
    "Keep the instructions to 4000 characters or fewer.",
  );
  expect(saved).toEqual([]);
});

it("answers malformed forms with help and leaves other requests to Carl", async () => {
  const { deps, saved } = store();
  expect(await instructionsCommand(message("instructions set"), deps)).toMatch(
    /^Use `instructions`/,
  );
  expect(await instructionsCommand(message("instructions clear now"), deps)).toMatch(/^Use/);
  for (const text of [
    "instructions for the new laptop?",
    "give me setup instructions",
    "settings",
  ]) {
    expect(await instructionsCommand(message(text), deps)).toBeUndefined();
  }
  expect(
    await instructionsCommand(message("instructions", admin, "follow-up"), deps),
  ).toBeUndefined();
  expect(saved).toEqual([]);
});
