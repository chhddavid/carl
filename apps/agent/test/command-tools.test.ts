import { inboundMessage, memberId } from "@carl/core";
import type { InboundMessage, WorkspaceId } from "@carl/core";
import { FakeLanguageModel } from "@carl/testing";
import { setupNetwork } from "@msw/cloudflare";
import { getAgentByName } from "agents";
import { simulateReadableStream } from "ai";
import { runInDurableObject } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { HttpResponse, http } from "msw";
import { afterAll, afterEach, beforeAll, beforeEach, expect, it } from "vitest";
import { z } from "zod";
import { carlCommands } from "../src/carl-commands.js";
import { threadAgentName } from "../src/job.js";
import { McpCrypto } from "../src/mcp/crypto.js";
import { wireThread } from "../src/wiring/thread.js";

const admin = memberId.parse("U_ADMIN");
const member = memberId.parse("U_MEMBER");
const network = setupNetwork();
const posts: { method: string; text: string; channel: string; thread: string }[] = [];

beforeAll(() => {
  network.enable();
});
afterEach(() => {
  network.resetHandlers();
});
afterAll(() => {
  network.disable();
});
beforeEach(() => {
  posts.length = 0;
  network.use(
    http.post<{ method: string }>("https://slack.com/api/:method", async ({ params, request }) => {
      const body = await request.formData();
      const field = (key: string) => z.string().safeParse(body.get(key)).data ?? "";
      const text = field("text") || field("markdown_text");
      posts.push({
        method: params.method,
        text,
        channel: field("channel"),
        thread: field("thread_ts"),
      });
      switch (params.method) {
        case "users.info":
          return HttpResponse.json({ ok: true, user: { is_admin: field("user") === admin } });
        case "conversations.open":
          return HttpResponse.json({ ok: true, channel: { id: "D_OPENED" } });
        case "conversations.replies":
          return HttpResponse.json({
            ok: true,
            messages: [{ ts: field("ts"), text: "the request", user: admin }],
          });
        default:
          return HttpResponse.json({ ok: true, ts: "140.002" });
      }
    }),
    http.all("*", () => HttpResponse.error()),
  );
});

function message(workspace: string, user: string, text: string, channelId = "C_TOOLS") {
  return inboundMessage.parse({
    workspaceId: workspace,
    channelId,
    threadTs: "140.001",
    messageTs: "140.001",
    userId: user,
    eventId: `Ev_${workspace}`,
    text,
    trigger: channelId.startsWith("D") ? "direct" : "mention",
  });
}

async function commandsFor(inbound: InboundMessage) {
  return carlCommands(inbound, await wireThread(env, inbound.workspaceId));
}

it("runs every command tool as the message's member and keeps the commands' permission rules", async () => {
  const team = "T_TOOLS_EXECUTOR";
  const asMember = await commandsFor(message(team, member, "help me"));
  const asAdmin = await commandsFor(message(team, admin, "help me"));
  const adminOnly = "Only a Slack workspace admin or owner can do that.";

  expect(await asMember.connect({ target: "linear", private: false })).toBe(adminOnly);
  expect(posts.some(({ text }) => text.includes("/mcp/connect/"))).toBe(false);
  expect(await asMember.connect({ target: "salesforce", private: false })).toContain("connect <");

  const sent = await asAdmin.connect({ target: "linear", private: false });
  expect(sent).toContain("I sent you a setup link in a direct message.");
  expect(sent).not.toContain("/mcp/connect/");
  const link = posts.find(({ channel }) => channel === "D_OPENED");
  expect(link?.text).toContain("/mcp/connect/");

  const listed = await asAdmin.listConnections();
  const id = /c_[a-z2-7]{8}/.exec(listed)?.[0];
  if (!id) throw new Error("Expected a connection ID in the list");
  expect(listed).toContain("Linear");
  expect(await asMember.manageConnection({ id, action: "disable" })).toBe(adminOnly);
  expect(await asMember.setToolAccess({ id, tool: "list_issues", access: "deny" })).toBe(adminOnly);
  expect(await asAdmin.setToolAccess({ id, tool: "list_issues", access: "deny" })).toContain(
    "direct message",
  );
  // Preset tools can be allowed and denied too; this pending connection has no tools yet.
  expect(posts.at(-2)?.text).toBe("This server did not advertise that tool.");

  const draft = await asMember.createSchedule({
    request: "remind me tomorrow at 9am to send the invoice",
  });
  expect(draft).toContain("Reply `confirm` in this thread to save it, or `cancel`.");
  expect(await asMember.createSchedule({ request: "do it later" })).toContain("Try `remind me");
  expect(await asMember.listSchedules()).toBe("There are no saved schedules.");
  expect(await asMember.manageSchedule({ id: "abcdef", action: "pause" })).toContain(
    "I couldn't find schedule abcdef.",
  );

  const saved = await asMember.remember({ fact: "we deploy on Tuesdays" });
  const factId = Number(/fact (\d+)/.exec(saved)?.[1]);
  expect(saved).toBe(`Saved as fact ${String(factId)} for this conversation.`);
  expect(await asAdmin.listMemory()).toContain("we deploy on Tuesdays");
  expect(await asAdmin.editMemory({ id: factId, fact: "we deploy on Fridays" })).toContain(
    "Only the person who saved it can change it.",
  );
  expect(await asMember.editMemory({ id: factId, fact: "we deploy on Fridays" })).toBe(
    `Updated fact ${String(factId)}.`,
  );
  expect(await asMember.remember({ fact: "x".repeat(301) })).toContain("300 characters");
});

async function inspectLedger(team: WorkspaceId) {
  const stub = await getAgentByName(env.WORKSPACE_AGENT, team);
  return runInDurableObject(stub, (_agent, state) =>
    state.storage.sql
      .exec<{ kind: string; task_id: string; member_id: string; reservation_id: string }>(
        "SELECT kind, task_id, member_id, reservation_id FROM ledger_entries ORDER BY rowid",
      )
      .toArray(),
  );
}

const usage = {
  inputTokens: { total: 9, noCache: 9, cacheRead: undefined, cacheWrite: undefined },
  outputTokens: { total: 4, text: 4, reasoning: undefined },
};

it.each([
  ["T_TOOLS_TYPO", "connet linear"],
  ["T_TOOLS_SLASH", "/linear connect"],
])(
  "in a DM, %s's %j reaches the model, which connects Linear with its tool",
  async (team, text) => {
    const job = { kind: "message" as const, eventId: `Ev_${team}`, retryNum: 0 };
    const inbound = message(team, admin, text, "D_TOOLS");
    const thread = await getAgentByName(env.THREAD_AGENT, threadAgentName(inbound));
    // Streams are built inside each call: workerd refuses I/O objects made in another context.
    const steps = [
      [
        {
          type: "tool-call" as const,
          toolCallId: "c1",
          toolName: "connect",
          input: '{"target":"linear"}',
        },
        {
          type: "finish" as const,
          finishReason: { unified: "tool-calls" as const, raw: "tool_use" },
          usage,
        },
      ],
      [
        { type: "text-start" as const, id: "t" },
        { type: "text-delta" as const, id: "t", delta: "Open the link above to connect Linear." },
        { type: "text-end" as const, id: "t" },
        {
          type: "finish" as const,
          finishReason: { unified: "stop" as const, raw: "end_turn" },
          usage,
        },
      ],
    ];
    const model = new FakeLanguageModel({
      doStream: () =>
        Promise.resolve({
          stream: simulateReadableStream({
            chunks: [{ type: "stream-start" as const, warnings: [] }, ...(steps.shift() ?? [])],
          }),
        }),
    });
    await runInDurableObject(thread, (agent) => {
      Object.defineProperty(agent, "wireTask", {
        value: ((bindings, workspace) =>
          wireThread(bindings, workspace, {
            models: { resolve: (_workspace, spec) => Promise.resolve({ model, spec }) },
          })) satisfies typeof wireThread,
      });
    });

    await thread.run({ ...job, message: inbound });

    const [first, second] = model.doStreamCalls;
    expect(model.doStreamCalls).toHaveLength(2);
    const names = first?.tools?.map(({ name }) => name);
    expect(names).toEqual(
      expect.arrayContaining(["connect", "list_connections", "manage_connection", "remember"]),
    );
    expect(JSON.stringify(first?.prompt)).toContain("Carl has no slash commands");
    expect(JSON.stringify(second?.prompt)).toContain("Carl posted the result privately");

    // The setup link is the real flow: a signed link for a pending Linear connection, in the DM.
    const link = posts.find(({ text: posted }) => posted.includes("/mcp/connect/"));
    expect(link).toMatchObject({
      method: "chat.postMessage",
      channel: "D_TOOLS",
      thread: "140.001",
    });
    const token = /\/mcp\/connect\/([^|>]+)/.exec(link?.text ?? "")?.[1] ?? "";
    const claims = await new McpCrypto(env.MCP_TOKEN_ENCRYPTION_KEY).verify(token, team);
    expect(claims?.connectionId).toMatch(/^c_[a-z2-7]{8}$/);
    expect(posts.find(({ method }) => method === "chat.stopStream")?.text).toBe(
      "Open the link above to connect Linear.",
    );
    expect(JSON.stringify(posts)).not.toMatch(/notion|developer settings|api key/i);

    const rows = await inspectLedger(inbound.workspaceId);
    expect(rows.map(({ kind }) => kind)).toEqual(["reserve", "settle", "reserve", "settle"]);
    for (const row of rows) expect(row).toMatchObject({ task_id: job.eventId, member_id: admin });
    expect(rows[0]?.reservation_id).toBe(rows[1]?.reservation_id);
    expect(rows[2]?.reservation_id).toBe(rows[3]?.reservation_id);
    expect(rows[0]?.reservation_id).not.toBe(rows[2]?.reservation_id);
  },
);
