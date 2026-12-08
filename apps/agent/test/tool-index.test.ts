import { inboundMessage, memberId, taskId } from "@carl/core";
import { FakeLanguageModel } from "@carl/testing";
import { setupNetwork } from "@msw/cloudflare";
import { getAgentByName } from "agents";
import { simulateReadableStream } from "ai";
import { createExecutionContext, runInDurableObject } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { HttpResponse, http } from "msw";
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { z } from "zod";
import worker from "../src/index.js";
import { threadAgentName } from "../src/job.js";
import { McpStore } from "../src/mcp/store.js";
import type { McpToolRow } from "../src/mcp/store.js";
import { wireThread } from "../src/wiring/thread.js";

const admin = { memberId: memberId.parse("U_ADMIN") };
const member = { memberId: memberId.parse("U_MEMBER") };
const anchor = { channelId: "C_INDEX", threadTs: "140.001" };
const network = setupNetwork();
const listed: string[] = [];
const rpc = z.object({ id: z.union([z.string(), z.number()]).optional(), method: z.string() });
const schema = JSON.stringify({
  type: "object",
  properties: { query: { type: "string", description: "Text to search for" } },
});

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
  listed.length = 0;
  network.use(
    http.post<{ method: string }>("https://slack.com/api/:method", async ({ params, request }) => {
      const body = await request.formData();
      if (params.method === "users.info")
        return HttpResponse.json({ ok: true, user: { is_admin: body.get("user") === "U_ADMIN" } });
      if (params.method === "conversations.open")
        return HttpResponse.json({ ok: true, channel: { id: "D_INDEX" } });
      return HttpResponse.json({ ok: true, ts: "140.002" });
    }),
    http.all("*", () => HttpResponse.error()),
  );
});

/** A server with no auth that lists one tool and holds `tools/list` while `gate` is pending. */
function fakeServer(url: string, gate?: Promise<void>) {
  network.use(
    http.get(url, () => new HttpResponse(null, { status: 405 })),
    http.post(url, async ({ request }) => {
      const { id, method } = rpc.parse(await request.json());
      const reply = (result: object) => HttpResponse.json({ jsonrpc: "2.0", id, result });
      if (method === "initialize")
        return reply({
          protocolVersion: "2025-06-18",
          capabilities: { tools: {} },
          serverInfo: { name: "fixture", version: "1.0" },
        });
      if (method === "notifications/initialized") return new HttpResponse(null, { status: 202 });
      if (method === "tools/list") {
        listed.push(url);
        await gate;
        return reply({ tools: [{ name: "fresh_tool", inputSchema: { type: "object" } }] });
      }
      return HttpResponse.json({ jsonrpc: "2.0", id, error: { code: -32601, message: "No" } });
    }),
  );
}

async function connect(workspace: string, url: string, visibility = false) {
  fakeServer(url);
  const stub = await getAgentByName(env.WORKSPACE_AGENT, workspace);
  const start = await stub.mcpCommand({
    actor: admin,
    ...anchor,
    action: { kind: "connect", target: url, private: visibility },
  });
  const link = z.url().parse(/<(https?:[^|>]+)\|/.exec(start.text)?.[1]);
  const page = await worker.fetch(new Request(link), env, createExecutionContext());
  expect(page.status).toBe(200);
  const ids = await runInDurableObject(stub, (_agent, state) =>
    state.storage.sql.exec("SELECT id, url FROM mcp_connections").toArray(),
  );
  const id = z
    .object({ id: z.string(), url: z.string() })
    .array()
    .parse(ids)
    .find((row) => row.url === url)?.id;
  if (!id) throw new Error("Expected a connection");
  return { stub, id };
}

function tool(name: string, description: string): McpToolRow {
  return { name, description, input_schema: schema, annotations: "{}" };
}

function decoys(count: number) {
  return Array.from({ length: count }, (_, i) =>
    tool(`tool_${String(i)}`, `Manage records of kind ${String(i)} for the team.`),
  );
}

/** Replaces a connection's cached tools and lets an admin allow those listed in `allow`. */
async function index(
  stub: Awaited<ReturnType<typeof connect>>["stub"],
  id: string,
  rows: readonly McpToolRow[],
  allow = rows.map(({ name }) => name),
) {
  await runInDurableObject(stub, async (_agent, state) => {
    const store = new McpStore(state.storage);
    await store.replaceTools(id, new Map(rows.map((row) => [row.name, row])));
    for (const name of allow) store.setToolAccess(id, name, admin.memberId, "allow");
  });
}

const search = (stub: Awaited<ReturnType<typeof connect>>["stub"], query: string) =>
  stub.searchMcpTools({ taskId: taskId.parse("index"), actor: member, query });

it("ranks the best tool first among 300, never offering Off tools or others' private ones", async () => {
  const { stub, id } = await connect("T_INDEX_RANK", "https://tracker.example.test/mcp");
  const secret = await connect("T_INDEX_RANK", "https://secret.example.test/mcp", true);
  await index(stub, id, [
    ...decoys(297),
    tool("list_issues", "List open issues in a project."),
    tool("get_issue", "Get one issue by its key."),
    tool("close_open_issues", "Close open issues in bulk."),
  ]);
  await index(secret.stub, secret.id, [tool("list_open_issues", "List open issues, privately.")]);
  // Denied by an admin: Off.
  await runInDurableObject(stub, (_agent, state) => {
    new McpStore(state.storage).setToolAccess(id, "close_open_issues", admin.memberId, "deny");
  });
  const result = await search(stub, "open issues");
  if (!result.ok) throw new Error(result.message);
  expect(result.matches[0]?.name).toBe(`${id}/list_issues`);
  expect(result.matches.length).toBeLessThanOrEqual(5);
  const names = result.matches.map(({ name }) => name);
  expect(names).not.toContain(`${id}/close_open_issues`);
  expect(names.some((name) => name.startsWith(secret.id))).toBe(false);
  expect(result.matches[0]?.input).toBe("query: string");
});

it("marks Ask tools as needing approval and keeps Off tools out of results", async () => {
  const { stub, id } = await connect("T_INDEX_ASK", "https://asking.example.test/mcp");
  await index(
    stub,
    id,
    [
      tool("list_reports", "List reports."),
      tool("delete_reports", "Delete reports."),
      { ...tool("archive_reports", "Archive reports."), annotations: '{"destructiveHint":true}' },
    ],
    ["list_reports"],
  );
  await runInDurableObject(stub, (_agent, state) => {
    new McpStore(state.storage).setToolAccess(id, "delete_reports", admin.memberId, "deny");
  });
  const result = await search(stub, "reports");
  if (!result.ok) throw new Error(result.message);
  const byName = new Map(result.matches.map((match) => [match.name, match.approval]));
  expect(byName.get(`${id}/list_reports`)).toBeUndefined();
  expect(byName.has(`${id}/list_reports`)).toBe(true);
  // A custom tool an admin hasn't allowed, or one marked destructive, asks a member first.
  expect(byName.get(`${id}/archive_reports`)).toBe("required");
  expect(byName.has(`${id}/delete_reports`)).toBe(false);
});

it("finds tools across two connections and narrows to a named one", async () => {
  const a = await connect("T_INDEX_TWO", "https://alpha.example.test/mcp");
  const b = await connect("T_INDEX_TWO", "https://beta.example.test/mcp");
  await index(a.stub, a.id, [tool("list_invoices", "List invoices for a customer.")]);
  await index(b.stub, b.id, [tool("send_invoice_reminder", "Draft an invoice reminder.")]);
  const both = await search(a.stub, "invoice");
  if (!both.ok) throw new Error(both.message);
  expect(both.matches.map(({ name }) => name.split("/")[0]).sort()).toEqual([a.id, b.id].sort());
  const named = await a.stub.searchMcpTools({
    taskId: taskId.parse("index"),
    actor: member,
    query: "invoice",
    connection: b.id,
  });
  expect(named).toMatchObject({ ok: true, matches: [{ name: `${b.id}/send_invoice_reminder` }] });
});

it("searches stale tool lists without waiting, then refreshes them after the task", async () => {
  const url = "https://stale.example.test/mcp";
  const { stub, id } = await connect("T_INDEX_STALE", url);
  await index(stub, id, [tool("list_issues", "List open issues.")]);
  await runInDurableObject(stub, (_agent, state) => {
    state.storage.sql.exec("UPDATE mcp_tools SET discovered_at = 1 WHERE connection_id = ?", id);
  });
  let release: () => void = () => undefined;
  fakeServer(
    url,
    new Promise<void>((resolve) => {
      release = resolve;
    }),
  );
  listed.length = 0;
  await expect(search(stub, "issues")).resolves.toMatchObject({
    ok: true,
    matches: [{ name: `${id}/list_issues` }],
  });
  expect(listed).toEqual([]);
  const refresh = stub.refreshMcpTools();
  await vi.waitFor(() => {
    expect(listed).toContain(url);
  });
  release();
  await refresh;
  const rows = await runInDurableObject(stub, (_agent, state) =>
    state.storage.sql
      .exec("SELECT name, discovered_at FROM mcp_tools WHERE connection_id = ?", id)
      .toArray(),
  );
  expect(rows).toEqual([{ name: "fresh_tool", discovered_at: expect.any(Number) as unknown }]);
  expect(z.object({ discovered_at: z.number() }).parse(rows[0]).discovered_at).toBeGreaterThan(1);
});

interface Recorded {
  readonly first: string;
  readonly prompts: string[];
}

/** Runs one Slack task with a scripted model and returns what the model was sent. */
async function runTask(
  workspace: string,
  text: string,
  script: readonly ({ toolName: string; input: object } | undefined)[],
): Promise<Recorded> {
  const prompts: string[] = [];
  let first = "";
  const model = new FakeLanguageModel({
    doStream: (options) => {
      const call = script[prompts.length];
      if (!prompts.length) first = JSON.stringify({ tools: options.tools, prompt: options.prompt });
      prompts.push(JSON.stringify(options.prompt));
      const parts = call
        ? [
            {
              type: "tool-call" as const,
              toolCallId: `call-${String(prompts.length)}`,
              toolName: call.toolName,
              input: JSON.stringify(call.input),
            },
          ]
        : [
            { type: "text-start" as const, id: "a" },
            { type: "text-delta" as const, id: "a", delta: "Done." },
            { type: "text-end" as const, id: "a" },
          ];
      return Promise.resolve({
        stream: simulateReadableStream({
          chunks: [
            ...parts,
            {
              type: "finish",
              finishReason: { unified: call ? "tool-calls" : "stop", raw: "stop" },
              usage: {
                inputTokens: { total: 9, noCache: 9, cacheRead: undefined, cacheWrite: undefined },
                outputTokens: { total: 4, text: 4, reasoning: undefined },
              },
            },
          ],
        }),
      });
    },
  });
  const message = inboundMessage.parse({
    workspaceId: workspace,
    ...anchor,
    messageTs: `140.${String(Date.now())}`,
    userId: member.memberId,
    eventId: `index-${workspace}`,
    text,
    trigger: "mention",
  });
  const thread = await getAgentByName(env.THREAD_AGENT, threadAgentName(message));
  await runInDurableObject(thread, (agent) => {
    Object.defineProperty(agent, "wireTask", {
      value: ((bindings, team) =>
        wireThread(bindings, team, {
          models: { resolve: (_workspace, spec) => Promise.resolve({ model, spec }) },
        })) satisfies typeof wireThread,
    });
  });
  await thread.run({ kind: "message", eventId: message.eventId, retryNum: 0, message });
  return { first, prompts };
}

it("sends the same request size with 5 or 300 indexed tools", async () => {
  const url = "https://flat.example.test/mcp";
  const small = await connect("T_INDEX_FIVE", url);
  const large = await connect("T_INDEX_300", url);
  await index(small.stub, small.id, decoys(5));
  await index(large.stub, large.id, decoys(300));
  const question = "<@U_CARL> what records do we have?";
  const five = await runTask("T_INDEX_FIVE", question, [undefined]);
  const many = await runTask("T_INDEX_300", question, [undefined]);
  const bytes = (value: string) => new TextEncoder().encode(value).byteLength;
  expect(five.first).toContain("search_tools");
  // Connection IDs differ but have the same length, so the whole request is the same size.
  expect(bytes(many.first)).toBe(bytes(five.first));
  expect(many.first.replaceAll(large.id, small.id)).toBe(five.first);
});

it("shows the model a visible error for a tool removed after it was found", async () => {
  const { stub, id } = await connect("T_INDEX_REMOVED", "https://removed.example.test/mcp");
  await index(stub, id, [tool("list_issues", "List open issues."), ...decoys(2)]);
  const found = await search(stub, "issues");
  expect(found).toMatchObject({ ok: true, matches: [{ name: `${id}/list_issues` }] });
  await index(stub, id, decoys(2));
  const run = await runTask("T_INDEX_REMOVED", "<@U_CARL> list the open issues", [
    { toolName: "call_tool", input: { name: `${id}/list_issues`, arguments: {} } },
    undefined,
  ]);
  expect(run.prompts).toHaveLength(2);
  expect(run.prompts[1]).toContain("Carl refused a tool the server did not advertise.");
});
