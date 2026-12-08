import { mcpResultText, runApprovedCarlCall } from "@carl/core";
import type { ResultStore, SuspendedTask } from "@carl/core";
import { carlCommands } from "../carl-commands.js";
import { agentLogger, errorCode } from "../wiring/config.js";
import type { wireThread } from "../wiring/thread.js";
import type { ApprovalRow } from "./store.js";

type ThreadWiring = Awaited<ReturnType<typeof wireThread>>;

export const rejectedResult =
  "The member rejected this call, so Carl didn't run it. Don't retry it; tell the member it wasn't done.";
const approvedMcpDeadlineMs = 60_000;

/**
 * Runs exactly the stored call with the stored arguments, as the requester. The workspace checks
 * access again: a refusal becomes the result the model sees, and nothing else runs. A large
 * result is stored under the task, like any other, so the resumed task can read it.
 */
export async function runApprovedCall(
  row: ApprovalRow,
  state: SuspendedTask,
  wiring: ThreadWiring,
  results: ResultStore,
): Promise<{ readonly result: string; readonly untrusted: boolean }> {
  const { call } = row;
  const logger = agentLogger();
  const fields = { approvalId: row.id, taskId: row.task_id, tool: call.tool };
  if (call.kind === "mcp") {
    if (!wiring.mcp)
      return { result: "Carl didn't run it: connections are off.", untrusted: false };
    const actor = state.mcp?.actor ?? {
      memberId: row.requester,
      ...(row.org_id === null ? {} : { orgId: row.org_id }),
    };
    const outcome = await wiring.mcp.call({
      taskId: row.task_id,
      actor,
      connectionId: call.connectionId,
      tool: call.tool,
      args: call.args,
      approved: true,
      deadline: Date.now() + approvedMcpDeadlineMs,
    });
    logger.info("approval.call.finished", {
      ...fields,
      connectionId: call.connectionId,
      code: outcome.ok ? "ok" : outcome.code,
    });
    return outcome.ok
      ? {
          result: await mcpResultText(row.task_id, outcome.text, { results, logger }),
          untrusted: true,
        }
      : { result: `Carl didn't run it: ${outcome.message}`, untrusted: false };
  }
  if (!row.trigger) {
    return { result: "Carl didn't run it: the request has no conversation.", untrusted: false };
  }
  try {
    // The commands enforce who may do what, at the time the call runs.
    const result = await runApprovedCarlCall(carlCommands(row.trigger, wiring), call);
    logger.info("approval.call.finished", { ...fields, code: "ok" });
    return { result, untrusted: false };
  } catch (error) {
    logger.warn("approval.call.failed", { ...fields, code: errorCode(error) });
    return { result: "Carl couldn't run that command.", untrusted: false };
  }
}
