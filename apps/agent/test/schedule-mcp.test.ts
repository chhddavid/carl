import { D1LedgerRepository } from "@carl/billing";
import { inboundMessage, mcpPresets, memberId, microUsd, orgId, workspaceId } from "@carl/core";
import { D1SlackInstallations, importTokenKey } from "@carl/slack";
import { FakeLanguageModel, seedActivePlan } from "@carl/testing";
import { setupNetwork } from "@msw/cloudflare";
import { getAgentByName } from "agents";
import { simulateReadableStream } from "ai";
import {
  applyD1Migrations,
  createExecutionContext,
  createMessageBatch,
  getQueueResult,
  runInDurableObject,
} from "cloudflare:test";
import { env } from "cloudflare:workers";
import { HttpResponse, http } from "msw";
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { z } from "zod";
import worker from "../src/index.js";
import { scheduleJob, scheduleThreadName, threadAgentName } from "../src/job.js";
import type { ScheduleJob } from "../src/job.js";
import { mcpCallbackUrl } from "../src/mcp/oauth.js";
import { McpStore } from "../src/mcp/store.js";
import { wireThread } from "../src/wiring/thread.js";
import { WorkspaceLedger } from "../src/workspace-ledger.js";

const network = setupNetwork();
const slackCalls: { method: string; body: FormData }[] = [];
const creator = memberId.parse("U_CREATOR");
const channel = "C_SCHEDULE";
const dm = "D_CREATOR";
const parent = "1700000000.000001";
const anchor = "1700000001.000002";
const connectionId = "c_aaaaaaaa";
const accessToken = "fixture-linear-access";
const request = "every Monday at 9 post a digest of last week's Linear issues";
const toolName = "list_issues";
const issue = "ENG-42 Fix the digest https://linear.app/example/issue/ENG-42";
const answer = `Last week: ${issue}`;

beforeAll(async () => {
  if (env.DB) {
    if (!env.TEST_MIGRATIONS) throw new Error("Hosted tests need D1 migrations");
    await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);
  }
  network.enable();
});

beforeEach(() => {
  slackCalls.length = 0;
  network.use(
    http.post<{ method: string }>("https://slack.com/api/:method", async ({ params, request }) => {
      const { method } = params;
      // Carl's own identity lookup is not part of what these tests count.
      if (method === "auth.test")
        return HttpResponse.json({ ok: true, user_id: "U_carl", bot_id: "B_carl" });
      const body = await request.formData();
      slackCalls.push({ method, body });
      switch (method) {
        case "users.info":
          return HttpResponse.json({ ok: true, user: { tz: "Europe/London" } });
        case "conversations.open":
          return HttpResponse.json({ ok: true, channel: { id: dm } });
        case "chat.postMessage":
        case "chat.startStream":
          return HttpResponse.json({ ok: true, ts: anchor });
        case "assistant.threads.setStatus":
        case "chat.stopStream":
          return HttpResponse.json({ ok: true });
        default:
          return HttpResponse.json({ ok: false, error: "unexpected_fixture_call" });
      }
    }),
    http.all("*", () => HttpResponse.error()),
  );
});

afterEach(() => {
  network.resetHandlers();
});
afterAll(() => {
  network.disable();
});

const rpc = z.object({
  id: z.union([z.string(), z.number()]).optional(),
  method: z.string(),
  params: z
    .object({ name: z.string().optional(), protocolVersion: z.string().optional() })
    .optional(),
});

function mockLinear() {
  const call = vi.fn();
  network.use(
    http.get(mcpPresets.linear.url, () => new HttpResponse(null, { status: 405 })),
    http.post(mcpPresets.linear.url, async ({ request }) => {
      expect(request.headers.get("authorization")).toBe(`Bearer ${accessToken}`);
      const { id, method, params } = rpc.parse(await request.json());
      const reply = (result: object) => HttpResponse.json({ jsonrpc: "2.0", id, result });
      switch (method) {
        case "initialize":
          return reply({
            protocolVersion: params?.protocolVersion,
            capabilities: { tools: {} },
            serverInfo: { name: "Linear", version: "1" },
          });
        case "notifications/initialized":
          return new HttpResponse(null, { status: 202 });
        case "tools/list":
          return reply({ tools: [{ name: toolName, inputSchema: { type: "object" } }] });
        case "tools/call":
          call(params?.name);
          return reply({ content: [{ type: "text", text: issue }] });
        default:
          return HttpResponse.json({
            jsonrpc: "2.0",
            id,
            error: { code: -32601, message: "Unknown method" },
          });
      }
    }),
  );
  return call;
}

async function fixture(name: string, visibility: "workspace" | "private" = "workspace") {
  const team = workspaceId.parse(`T_schedule_mcp_${name}`);
  const org = env.DB ? orgId.parse(`schedule-mcp-${name}`) : undefined;
  const hostedLedger = env.DB && new D1LedgerRepository(env.DB);
  if (env.DB && org && hostedLedger) {
    await env.DB.prepare("INSERT INTO orgs (id, created_at) VALUES (?, 0)").bind(org).run();
    await seedActivePlan(env.DB, org);
    const installations = new D1SlackInstallations(
      env.DB,
      await importTokenKey(env.SLACK_TOKEN_ENCRYPTION_KEY),
    );
    await installations.link(
      {
        teamId: team,
        orgId: org,
        botUserId: memberId.parse("U_CARL"),
        botToken: "xoxb-fixture-schedules",
        installerUserId: creator,
      },
      0,
    );
    await hostedLedger.append(org, {
      kind: "topup",
      amount: microUsd(100_000),
      idempotencyKey: `topup-${name}`,
      createdAt: 0,
    });
  }
  const workspace = await getAgentByName(env.WORKSPACE_AGENT, team);
  const send = vi
    .fn<Queue["send"]>()
    .mockResolvedValue({ metadata: { metrics: { backlogCount: 0, backlogBytes: 0 } } });
  await runInDurableObject(workspace, async (agent, state) => {
    Object.defineProperty(agent, "env", { value: { ...env, CARL_JOBS: { send } } });
    const store = new McpStore(state.storage);
    store.create({
      id: connectionId,
      workspace_id: team,
      org_id: org ?? null,
      name: mcpPresets.linear.name,
      preset: "linear",
      url: mcpPresets.linear.url,
      auth: "oauth",
      visibility,
      owner_member_id: creator,
      status: "active",
      sdk_server_id: connectionId,
      origin_channel: channel,
      origin_thread_ts: parent,
    });
    await store.replaceTools(
      connectionId,
      new Map([
        [
          toolName,
          {
            name: toolName,
            description: "List Linear issues",
            input_schema: JSON.stringify({ type: "object" }),
            annotations: "{}",
            allowed: true,
          },
        ],
      ]),
    );
    const provider = agent.createMcpOAuthProvider(mcpCallbackUrl(env.CARL_AGENT_URL, team));
    provider.serverId = connectionId;
    await provider.saveTokens({ access_token: accessToken, token_type: "Bearer" });
  });
  let count = 0;
  return {
    workspace,
    list: () =>
      workspace.listWorkspaceSchedules({
        workspaceId: team,
        orgId: org,
        channelId: channel,
        memberId: creator,
        isAdmin: false,
      }),
    ledger: () =>
      hostedLedger && org
        ? hostedLedger.entries(org, {})
        : runInDurableObject(workspace, (agent) =>
            new WorkspaceLedger(team, agent.sql.bind(agent)).entries(team, {}),
          ),
    async post(text: string, channelId = channel) {
      const eventId = `Ev_schedule_mcp_${String(++count)}`;
      const message = inboundMessage.parse({
        workspaceId: team,
        channelId,
        threadTs: parent,
        messageTs: count === 1 ? parent : `1700000000.${String(count).padStart(6, "0")}`,
        userId: creator,
        eventId,
        text: channelId === channel ? `<@U_CARL> ${text}` : text,
        trigger: channelId === channel ? "mention" : "direct",
      });
      const thread = await getAgentByName(env.THREAD_AGENT, threadAgentName(message));
      await thread.run({ kind: "message", eventId, retryNum: 0, message });
      return slackCalls.findLast(({ method }) => method === "chat.postMessage")?.body.get("text");
    },
    async fire(scheduleId: string, occurrence: number) {
      const key = { scheduleId, occurrence };
      await workspace.fireSchedule(key);
      const job = scheduleJob.parse({ kind: "schedule", workspaceId: team, ...key });
      expect(send).toHaveBeenCalledExactlyOnceWith(job);
      return job;
    },
  };
}

type Fixture = Awaited<ReturnType<typeof fixture>>;

async function approve(f: Fixture) {
  await f.post(request);
  expect(await f.post("confirm")).toContain("Saved schedule");
  const [saved] = await f.list();
  if (saved?.nextFireAt == null) throw new Error("Schedule is not armed");
  return f.fire(saved.id, saved.nextFireAt);
}

async function deliver(job: ScheduleJob, attempts = 1) {
  const id = `linear-${String(attempts)}`;
  const batch = createMessageBatch("carl-jobs", [
    { id, timestamp: Date.now(), body: job, attempts },
  ]);
  const context = createExecutionContext();
  await worker.queue(batch, env, context);
  expect((await getQueueResult(batch, context)).explicitAcks).toEqual([id]);
}

type StreamPart =
  Awaited<ReturnType<FakeLanguageModel["doStream"]>>["stream"] extends ReadableStream<infer Part>
    ? Part
    : never;

async function observeModel(job: ScheduleJob) {
  const usage = {
    inputTokens: { total: 9, noCache: 9, cacheRead: undefined, cacheWrite: undefined },
    outputTokens: { total: 4, text: 4, reasoning: undefined },
  };
  const step = (toolCallId: string, toolName: string, input: object): StreamPart[] => [
    { type: "tool-call", toolCallId, toolName, input: JSON.stringify(input) },
    { type: "finish", finishReason: { unified: "tool-calls", raw: "tool-calls" }, usage },
  ];
  const model = new FakeLanguageModel({
    doStream: ({ tools, prompt }) => {
      expect(tools?.map(({ name }) => name)).toEqual([
        "attach_csv",
        "call_tool",
        "read_result",
        "run_python",
        "search_tools",
      ]);
      const results = prompt.filter(({ role }) => role === "tool").length;
      if (results === 2) expect(JSON.stringify(prompt)).toContain(issue);
      const chunks: StreamPart[] =
        results === 0
          ? step("search", "search_tools", { query: "Linear issues" })
          : results === 1
            ? step("call", "call_tool", { name: `${connectionId}/${toolName}`, arguments: {} })
            : [
                { type: "text-start", id: "answer" },
                { type: "text-delta", id: "answer", delta: answer },
                { type: "text-end", id: "answer" },
                { type: "finish", finishReason: { unified: "stop", raw: "stop" }, usage },
              ];
      return Promise.resolve({ stream: simulateReadableStream<StreamPart>({ chunks }) });
    },
  });
  const thread = await getAgentByName(
    env.THREAD_AGENT,
    scheduleThreadName(job, { channelId: channel, threadTs: null }),
  );
  await runInDurableObject(thread, (agent) => {
    const wire: typeof wireThread = (bindings, team) =>
      wireThread(bindings, team, {
        models: { resolve: (_team, spec) => Promise.resolve({ model, spec }) },
      });
    Object.defineProperty(agent, "wireTask", { value: wire });
  });
  return model;
}

it("previews and saves the ID of the named workspace Linear connection", async () => {
  const f = await fixture("creation");
  expect(await f.post(request)).toContain(`Uses the Linear connection (\`${connectionId}\`).`);
  expect(await f.post("confirm")).toContain("Saved schedule");
  expect(await f.list()).toMatchObject([{ connectionId, creator, channelId: channel }]);
});

it("runs the Linear tool, bills the creator and ignores queue redelivery", async () => {
  const f = await fixture("fire");
  const call = mockLinear();
  const job = await approve(f);
  const model = await observeModel(job);
  slackCalls.length = 0;
  await deliver(job);
  await deliver(job, 2);
  expect(call).toHaveBeenCalledExactlyOnceWith(toolName);
  expect(model.doStreamCalls).toHaveLength(3);
  expect(
    slackCalls
      .filter(({ method }) => method === "chat.postMessage")
      .map(({ body }) => body.get("channel")),
  ).toEqual([channel]);
  expect(
    slackCalls
      .filter(({ method }) => method === "chat.stopStream")
      .map(({ body }) => body.get("markdown_text")),
  ).toEqual([answer]);
  const taskId = `schedule:${job.scheduleId}:${String(job.occurrence)}`;
  expect(
    (await f.ledger()).filter((entry) => "taskId" in entry && entry.taskId === taskId),
  ).toMatchObject(
    ["reserve", "settle", "reserve", "settle", "reserve", "settle"].map((kind) => ({
      kind,
      taskId,
      memberId: creator,
    })),
  );
});

it("pauses a disconnected schedule and DMs only its creator without invoking the model", async () => {
  const f = await fixture("disconnected");
  const job = await approve(f);
  const model = await observeModel(job);
  const timer = (await f.list())[0]?.timerId;
  if (!timer) throw new Error("Weekly schedule did not arm its next timer");
  await runInDurableObject(f.workspace, (_agent, state) => {
    new McpStore(state.storage).delete(connectionId);
  });
  slackCalls.length = 0;
  await deliver(job);
  await deliver(job, 2);
  expect(model.doStreamCalls).toHaveLength(0);
  expect((await f.ledger()).some(({ kind }) => kind === "reserve")).toBe(false);
  expect(await f.list()).toMatchObject([{ status: "paused", timerId: null, nextFireAt: null }]);
  await runInDurableObject(f.workspace, async (agent, state) => {
    expect(await agent.getScheduleById(timer)).toBeUndefined();
    expect(
      state.storage.sql
        .exec(
          "SELECT state, attempts, anchor_ts FROM schedule_runs WHERE schedule_id = ? AND occurrence = ?",
          job.scheduleId,
          job.occurrence,
        )
        .toArray(),
    ).toEqual([{ state: "failed", attempts: 1, anchor_ts: null }]);
  });
  expect(
    slackCalls
      .filter(({ method }) => method === "conversations.open")
      .map(({ body }) => body.get("users")),
  ).toEqual([creator]);
  const posts = slackCalls.filter(({ method }) => method.startsWith("chat."));
  expect(posts.map(({ method, body }) => [method, body.get("channel")])).toEqual([
    ["chat.postMessage", dm],
  ]);
  expect(posts[0]?.body.get("text")).toContain(
    `Paused schedule ${job.scheduleId} because its connection \`${connectionId}\` is unavailable.`,
  );
  expect(posts[0]?.body.get("text")).toContain(`@carl schedule resume ${job.scheduleId}`);
});

it("refuses private Linear in a channel and accepts it in the creator's DM", async () => {
  const f = await fixture("private", "private");
  expect(await f.post(request)).toContain(
    "Linear is a private connection, so this schedule can only post in your DM with Carl.",
  );
  expect(await f.post("confirm")).toContain("You don't have an open schedule draft");
  expect(await f.list()).toEqual([]);
  const preview = await f.post(request, dm);
  expect(preview).toContain(`Uses the Linear connection (\`${connectionId}\`).`);
  expect(preview).toContain("Its results post only in this DM because the connection is private.");
  expect(await f.post("confirm", dm)).toContain("Saved schedule");
  expect(await f.list()).toMatchObject([{ connectionId, creator, channelId: dm }]);
});
