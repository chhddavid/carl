import { WORKSPACE_INSTRUCTIONS_LIMIT, chatCommand } from "@carl/core";
import type { InboundMessage, MemberId } from "@carl/core";
import { escapeSlack } from "@carl/slack";
import type { WorkspaceAgent } from "./workspace-agent.js";
import { workspaceInstructionsInput } from "./workspace-settings.js";

/** The WorkspaceAgent stub: RPC returns promises even for synchronous methods. */
interface InstructionsStore {
  workspaceInstructions(
    ...args: Parameters<WorkspaceAgent["workspaceInstructions"]>
  ): Promise<string | undefined>;
  setWorkspaceInstructions(
    change: Parameters<WorkspaceAgent["setWorkspaceInstructions"]>[0],
  ): Promise<void>;
}

interface InstructionsCommands {
  readonly store: () => Promise<InstructionsStore>;
  readonly isAdmin: (member: MemberId) => Promise<boolean>;
}

const help =
  "Use `instructions` to see what Carl always follows in this workspace. Workspace admins can use " +
  "`instructions set <text>` and `instructions clear`, or edit them in Carl's App Home.";
const adminsOnly = "Only workspace admins and owners can change the workspace instructions.";

/** `instructions`, `instructions set <text>` and `instructions clear`. */
export async function instructionsCommand(
  message: InboundMessage,
  deps: InstructionsCommands,
): Promise<string | undefined> {
  if (message.trigger !== "mention" && message.trigger !== "direct") return;
  // Only the exact forms: "instructions for the new laptop?" is a request for Carl.
  const match = /^instructions(?:\s+(set|clear)\b\s*([\s\S]*))?$/i.exec(chatCommand(message.text));
  if (!match) return;
  const [, action, rest = ""] = match;
  const { workspaceId, userId } = message;

  if (action === undefined) {
    const current = await (await deps.store()).workspaceInstructions(workspaceId);
    return current
      ? `Carl follows these workspace instructions:\n>>>${escapeSlack(current)}`
      : `This workspace has no instructions yet. ${help}`;
  }
  const verb = action.toLowerCase();
  if (verb === "set" ? !rest.trim() : rest.trim()) return help;
  if (!(await deps.isAdmin(userId))) return adminsOnly;

  const text = workspaceInstructionsInput.safeParse(verb === "clear" ? "" : rest);
  if (!text.success) {
    return `Keep the instructions to ${String(WORKSPACE_INSTRUCTIONS_LIMIT)} characters or fewer.`;
  }
  await (
    await deps.store()
  ).setWorkspaceInstructions({ workspaceId, setBy: userId, text: text.data });
  return text.data
    ? "Saved. Carl follows these instructions from the next request, for everyone in this workspace."
    : "Removed the workspace instructions.";
}
