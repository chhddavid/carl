import { ValidationError, memberId } from "@carl/core";
import { describe, expect, it } from "vitest";
import { approvalMessage, decidedMessage } from "./approval-blocks.js";

const requester = memberId.parse("U_REQUESTER");
const value = JSON.stringify({ thread: "T1:C1:1.1", id: "a".repeat(32) });
const mcpCall = {
  kind: "mcp",
  toolCallId: "call-1",
  connectionId: "c_aaaaaaaa",
  connectionName: "Metrics",
  tool: "list_reports",
  args: { query: "<b> & q" },
} as const;

describe("approval message", () => {
  it("shows the tool, connection, requester and exact arguments with two buttons", () => {
    const { text, blocks } = approvalMessage({ call: mcpCall, requester, value });
    expect(text).toContain("Carl wants to run *list_reports* on *Metrics*");
    const json = JSON.stringify(blocks);
    expect(json).toContain("Requested by <@U_REQUESTER>");
    expect(json).toContain("&lt;b&gt; &amp; q");
    expect(blocks.at(-1)).toEqual({
      type: "actions",
      elements: [
        expect.objectContaining({ action_id: "approval:approve", style: "primary", value }),
        expect.objectContaining({ action_id: "approval:reject", style: "danger", value }),
      ],
    });
  });

  it("describes a destructive Carl command in plain words", () => {
    const call = {
      kind: "carl",
      toolCallId: "t",
      tool: "manage_connection",
      args: { id: "c_aaaaaaaa", action: "disconnect" },
    } as const;
    const json = JSON.stringify(approvalMessage({ call, requester, value }).blocks);
    expect(json).toContain("Carl wants to run *disconnect*");
    expect(json).toContain("Disconnect connection c_aaaaaaaa.");
  });

  it("keeps a server's tool name from breaking out of the bold text", () => {
    const call = { ...mcpCall, tool: "list*<!here>`x`" };
    const { text } = approvalMessage({ call, requester, value });
    expect(text).toContain("*list &lt;!here&gt; x *");
  });

  it("replaces the buttons with the decision and refuses oversized input", () => {
    const card = { call: mcpCall, requester, value };
    const approved = decidedMessage(card, { kind: "approved", by: requester });
    expect(JSON.stringify(approved.blocks)).not.toContain("approval:approve");
    expect(approved.text).toContain("Approved by <@U_REQUESTER>");
    expect(decidedMessage(card, { kind: "expired" }).text).toContain("Expired: not run");
    expect(() => approvalMessage({ ...card, value: "x".repeat(2_001) })).toThrow(ValidationError);
    const huge = { ...mcpCall, args: { query: "x".repeat(40_000) } };
    expect(() => approvalMessage({ ...card, call: huge })).toThrow(ValidationError);
  });
});
