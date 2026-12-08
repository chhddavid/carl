import { chatCommand, estimateScheduledInput, isScheduleRequest, replyPrivately } from "@carl/core";
import type { CarlCommands, InboundMessage } from "@carl/core";
import type { z } from "zod";
import { commandHelp, connectionCommand } from "./mcp/commands.js";
import { mcpSetupRequired } from "./mcp/workspace.js";
import { changeMemory, listMemory } from "./memory-commands.js";
import { changeSchedule, draftSchedule, listSchedules, scheduleHelp } from "./schedule-commands.js";
import type { ScheduleCommands } from "./schedule-commands.js";
import { errorCode } from "./wiring/config.js";
import type { wireThread } from "./wiring/thread.js";

type ThreadWiring = Awaited<ReturnType<typeof wireThread>>;
interface CommandReply {
  readonly text: string;
  readonly acknowledgment?: string | undefined;
}

const failed = "Carl couldn't run that command. Try again in a moment.";

/** The schedule commands' dependencies for one workspace and member. */
export function scheduleCommands(wiring: ThreadWiring, message: InboundMessage): ScheduleCommands {
  const { workspace, chat, deps, mcp, orgId, model, maxOutputTokens } = wiring;
  return {
    store: workspace,
    profiles: chat,
    logger: deps.logger,
    orgId,
    clock: deps.clock,
    ...(mcp && {
      route: (text: string) =>
        mcp.scheduleRoute({ actor: { memberId: message.userId, orgId }, text }),
    }),
    quote: (prompt) =>
      deps.quote(model, {
        inputTokensEstimate: estimateScheduledInput(prompt, message.userId),
        maxOutputTokens,
      }),
  };
}

/**
 * Carl's commands as model tools for the member who sent `message`. The actor and conversation
 * come from the message, never from the model, and each command runs the same workspace methods
 * as its text parser, which enforce who may do what.
 */
export function carlCommands(message: InboundMessage, wiring: ThreadWiring): CarlCommands {
  const { chat, deps, mcp, orgId } = wiring;
  const { workspaceId, channelId, threadTs, userId: memberId, eventId } = message;
  const ref = { workspaceId, channelId, threadTs };
  const schedules = scheduleCommands(wiring, message);
  const memory = wiring.memory(message);
  let saves = 0;

  async function run(command: string, work: () => Promise<string>) {
    try {
      return await work();
    } catch (error) {
      deps.logger.warn("command.tool.failed", { command, code: errorCode(error) });
      return failed;
    }
  }

  async function deliver({ text, acknowledgment }: CommandReply) {
    if (!acknowledgment) return text;
    await replyPrivately(chat, ref, memberId, text, acknowledgment);
    return channelId.startsWith("D")
      ? "Carl posted the result privately in this conversation. Don't repeat or guess it."
      : `Carl sent the result by direct message and told the member: "${acknowledgment}" Don't repeat or guess it.`;
  }

  function connection(command: z.input<typeof connectionCommand>) {
    return run(command.kind, async () => {
      if (!mcp) return mcpSetupRequired;
      const action = connectionCommand.safeParse(command);
      if (!action.success) return commandHelp;
      return deliver(
        await mcp.command({
          action: action.data,
          actor: { memberId, ...(orgId === undefined ? {} : { orgId }) },
          channelId,
          threadTs,
        }),
      );
    });
  }

  return {
    connect: (input) => connection({ kind: "connect", ...input }),
    listConnections: () => connection({ kind: "connections" }),
    manageConnection: ({ id, action }) => connection({ kind: action, id }),
    setToolAccess: ({ id, tool, access }) => connection({ kind: access, id, tool }),
    createSchedule: ({ request }) =>
      run("create_schedule", async () =>
        isScheduleRequest(chatCommand(request))
          ? ((await draftSchedule({ ...message, text: request }, schedules)) ?? scheduleHelp)
          : scheduleHelp,
      ),
    listSchedules: () => run("list_schedules", () => listSchedules(message, schedules)),
    manageSchedule: ({ id, action }) =>
      run("manage_schedule", () => changeSchedule(message, schedules, id, action)),
    remember: ({ fact }) =>
      run("remember", () =>
        changeMemory(memory, {
          kind: "save",
          eventId: `${eventId}:${String(++saves)}`,
          text: fact,
        }),
      ),
    listMemory: () => run("list_memory", () => listMemory(memory)),
    editMemory: ({ id, fact }) =>
      run("change_memory", () => changeMemory(memory, { kind: "edit", id, text: fact })),
    deleteMemory: ({ id }) =>
      run("change_memory", () => changeMemory(memory, { kind: "delete", id })),
  };
}
