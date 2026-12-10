import { createLogger, inboundMessage, memberId, reservationId, taskId } from "@carl/core";
import type { McpToolRequest, McpToolResult } from "@carl/core";
import { FakeLanguageModel } from "@carl/testing";
import { setupNetwork } from "@msw/cloudflare";
import { getAgentByName } from "agents";
import { simulateReadableStream } from "ai";
import { runInDurableObject } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { HttpResponse, http } from "msw";
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { threadAgentName } from "../src/job.js";
import type { McpSelection } from "../src/mcp/workspace.js";
import { TaskResults } from "../src/task-results.js";
import { wireThread } from "../src/wiring/thread.js";

const member = memberId.parse("U_RESULTS");
const connection = "c_rrrrrrrr";
const marker = "Body-marker-7f3a";
const network = setupNetwork();
const body = JSON.stringify({
  issues: Array.from({ length: 200 }, (_, i) => ({ id: `ENG-${String(i)}`, title: marker })),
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
  network.use(
    http.post("https://slack.com/api/:method", () => HttpResponse.json({ ok: true, ts: "150.2" })),
    http.all("*", () => HttpResponse.error()),
  );
});

/** WorkspaceAgent RPC results are disposable; these hold nothing to dispose. */
const rpcResult = <T extends object>(value: T) =>
  Promise.resolve({ ...value, [Symbol.dispose]: () => undefined });

const usage = {
  inputTokens: { total: 9, noCache: 9, cacheRead: undefined, cacheWrite: undefined },
  outputTokens: { total: 4, text: 4, reasoning: undefined },
};

/** Step 1 calls the tool; step 2 counts the stored rows, then answers or fails. */
function scriptedModel(count: () => number, fail: boolean) {
  const seen: number[] = [];
  let step = 0;
  const model = new FakeLanguageModel({
    doStream: () => {
      step++;
      if (step > 1) {
        seen.push(count());
        if (fail) return Promise.reject(new Error("Fixture provider failed"));
      }
      const parts =
        step === 1
          ? [
              {
                type: "tool-call" as const,
                toolCallId: "call-1",
                toolName: "call_tool",
                input: JSON.stringify({ name: `${connection}/list_issues`, arguments: {} }),
              },
            ]
          : [
              { type: "text-start" as const, id: "a" },
              { type: "text-delta" as const, id: "a", delta: "Done." },
              { type: "text-end" as const, id: "a" },
            ];
      const reason = step === 1 ? "tool-calls" : "stop";
      return Promise.resolve({
        stream: simulateReadableStream({
          chunks: [
            ...parts,
            { type: "finish", finishReason: { unified: reason, raw: reason }, usage },
          ],
        }),
      });
    },
  });
  return { model, seen };
}

async function runTask(workspace: string, fail: boolean) {
  const message = inboundMessage.parse({
    workspaceId: workspace,
    channelId: "C_RESULTS",
    threadTs: "150.001",
    messageTs: `150.${String(Date.now())}`,
    userId: member,
    eventId: `results-${workspace}`,
    text: "<@U_CARL> list the Linear issues",
    trigger: "mention",
  });
  const thread = await getAgentByName(env.THREAD_AGENT, threadAgentName(message));
  const count = () => 0;
  let rows = count;
  const lines: string[] = [];
  const consoleLines: unknown[][] = [];
  for (const level of ["log", "info", "warn", "error", "debug"] as const)
    vi.spyOn(console, level).mockImplementation((...args: unknown[]) => {
      consoleLines.push(args);
    });
  const call = vi.fn<(request: McpToolRequest) => ReturnType<typeof rpcResult<McpToolResult>>>(() =>
    rpcResult({ ok: true, text: body }),
  );
  const { model, seen } = scriptedModel(() => rows(), fail);
  await runInDurableObject(thread, (agent, state) => {
    rows = () => state.storage.sql.exec("SELECT task_id, bytes FROM task_results").toArray().length;
    Object.defineProperty(agent, "wireTask", {
      value: (async (bindings, team) => {
        const wiring = await wireThread(bindings, team, {
          models: { resolve: (_workspace, spec) => Promise.resolve({ model, spec }) },
        });
        if (!wiring.mcp) throw new Error("Expected MCP to be configured");
        const spec = {
          connectionId: connection,
          connectionName: "Linear",
          name: "list_issues",
          description: "List issues",
          inputSchema: { type: "object" as const },
          policy: "auto" as const,
        };
        return {
          ...wiring,
          mcp: {
            ...wiring.mcp,
            tools: () =>
              rpcResult({
                selected: true,
                tools: [spec],
                private: false,
                notices: [],
                catalog: [
                  { connectionId: connection, name: "Linear", summary: "issues", private: false },
                ],
              } satisfies McpSelection),
            call,
            search: () => rpcResult({ ok: true as const, matches: [] }),
            refresh: () => Promise.resolve(),
          },
          deps: {
            ...wiring.deps,
            // Billing has its own tests; the fixture's small cap shouldn't decide this one.
            billing: {
              reserve: (request) =>
                Promise.resolve({ id: reservationId.parse(`hold-${request.taskId}`), request }),
              settle: () => Promise.resolve(),
              release: () => Promise.resolve(),
            },
            logger: createLogger((line) => lines.push(line), "debug"),
          },
        };
      }) satisfies typeof wireThread,
    });
  });
  try {
    await thread.run({ kind: "message", eventId: message.eventId, retryNum: 0, message });
  } finally {
    vi.restoreAllMocks();
  }
  const after = await runInDurableObject(thread, (_agent, state) =>
    state.storage.sql.exec("SELECT task_id FROM task_results").toArray(),
  );
  return { seen, after, call, lines, consoleLines, model };
}

it("stores a large result in ThreadAgent SQLite during the task and deletes it after", async () => {
  const run = await runTask("T_RESULTS_OK", false);
  expect(run.call).toHaveBeenCalledOnce();
  expect(run.model.doStreamCalls).toHaveLength(2);
  expect(run.seen).toEqual([1]);
  expect(JSON.stringify(run.model.doStreamCalls[1]?.prompt)).toMatch(/stored as r_[a-z2-7]{10}/);
  expect(run.after).toEqual([]);
  expect(run.lines.join("\n")).toContain("mcp.result.stored");
  expect(run.lines.join("\n")).not.toContain(marker);
  expect(JSON.stringify(run.consoleLines)).not.toContain(marker);
});

it("deletes stored results after a model failure", async () => {
  const run = await runTask("T_RESULTS_FAIL", true);
  expect(run.seen[0]).toBe(1);
  expect(run.after).toEqual([]);
  expect(run.lines.join("\n")).not.toContain(marker);
  expect(JSON.stringify(run.consoleLines)).not.toContain(marker);
});

it("deletes a crashed task's results older than an hour when constructed", async () => {
  const thread = await getAgentByName(env.THREAD_AGENT, "results-stale");
  const remaining = await runInDurableObject(thread, async (agent, state) => {
    const sql = agent.sql.bind(agent);
    const now = Date.now();
    let clock = now - 2 * 60 * 60 * 1_000;
    const results = new TaskResults(sql, [], () => clock);
    await results.put(taskId.parse("stale-task"), "old");
    clock = now - 50 * 60 * 1_000;
    await results.put(taskId.parse("fresh-task"), "recent");
    expect(state.storage.sql.exec("SELECT task_id FROM task_results").toArray()).toHaveLength(2);
    new TaskResults(sql, [], () => now);
    return state.storage.sql.exec("SELECT task_id FROM task_results").toArray();
  });
  expect(remaining).toEqual([{ task_id: "fresh-task" }]);
});

it("keeps an old result of a task that waits for an approval", async () => {
  const thread = await getAgentByName(env.THREAD_AGENT, "results-waiting");
  const remaining = await runInDurableObject(thread, async (agent, state) => {
    const sql = agent.sql.bind(agent);
    const now = Date.now();
    const old = new TaskResults(sql, [], () => now - 2 * 60 * 60 * 1_000);
    await old.put(taskId.parse("waiting-task"), "kept");
    await old.put(taskId.parse("crashed-task"), "gone");
    new TaskResults(sql, [taskId.parse("waiting-task")], () => now);
    return state.storage.sql.exec("SELECT task_id FROM task_results").toArray();
  });
  expect(remaining).toEqual([{ task_id: "waiting-task" }]);
});

it("refuses to store past 2 MiB for a task and keeps handles to their task", async () => {
  const thread = await getAgentByName(env.THREAD_AGENT, "results-cap");
  await runInDurableObject(thread, async (agent) => {
    const results = new TaskResults(agent.sql.bind(agent));
    const task = taskId.parse("cap-task");
    const first = await results.put(task, "x".repeat(1_500_000));
    expect(first).toMatch(/^r_[a-z2-7]{10}$/);
    expect(await results.put(task, "y".repeat(600_000))).toBeUndefined();
    expect(await results.put(taskId.parse("other-task"), "y".repeat(600_000))).toBeDefined();
    expect(await results.read(taskId.parse("other-task"), first ?? "", {})).toBeUndefined();
    expect((await results.read(task, first ?? "", { offset: 0 }))?.nextOffset).toBe(3_500);
    await results.clear(task);
    expect(await results.read(task, first ?? "", {})).toBeUndefined();
  });
});
