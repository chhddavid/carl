import { chatCommand, formatUsdCents, memberId } from "@carl/core";
import type { InboundMessage, MemberId } from "@carl/core";
import { limitAmountHelp, readLimitAmount } from "./limit-amount.js";
import { memberUsageText, workspaceUsageText } from "./spend-text.js";
import type { WorkspaceAgent } from "./workspace-agent.js";

/** The WorkspaceAgent stub: RPC returns promises even for synchronous methods. */
interface UsageStore {
  usageSummary: WorkspaceAgent["usageSummary"];
  setMemberLimit(change: Parameters<WorkspaceAgent["setMemberLimit"]>[0]): Promise<void>;
  setDefaultMemberLimit(
    change: Parameters<WorkspaceAgent["setDefaultMemberLimit"]>[0],
  ): Promise<void>;
}

interface UsageCommands {
  readonly store: () => Promise<UsageStore>;
  readonly isAdmin: (member: MemberId) => Promise<boolean>;
}

const help =
  "Use `usage` to see your spend this month. Workspace admins can also use " +
  "`usage limit @member <amount|none>` and `usage default-limit <amount|none>`.";
const adminsOnly = "Only workspace admins and owners can change spend limits.";

function readMember(text: string): MemberId | undefined {
  const [, id] = /^<@([UW][A-Z0-9_]+)(?:\|[^>]*)?>$/.exec(text) ?? [];
  return id === undefined ? undefined : memberId.parse(id);
}

/** Replies are private: they show amounts, which never go in shared threads. */
export async function usageCommand(
  message: InboundMessage,
  deps: UsageCommands,
): Promise<string | undefined> {
  if (message.trigger !== "mention" && message.trigger !== "direct") return;
  const [name, ...args] = chatCommand(message.text).split(/\s+/);
  if (name?.toLowerCase() !== "usage") return;
  const { workspaceId, userId } = message;

  if (!args.length) {
    const isAdmin = await deps.isAdmin(userId);
    const summary = await (
      await deps.store()
    ).usageSummary({ workspaceId, memberId: userId, includeWorkspace: isAdmin });
    const text = memberUsageText(summary.member);
    return summary.workspace ? `${text}\n\n${workspaceUsageText(summary.workspace)}` : text;
  }

  const [action, first, second] = args;
  const isLimit = action?.toLowerCase() === "limit" && args.length === 3;
  const isDefault = action?.toLowerCase() === "default-limit" && args.length === 2;
  if (!isLimit && !isDefault) return help;
  if (!(await deps.isAdmin(userId))) return adminsOnly;

  if (isDefault) {
    const amount = readLimitAmount(first ?? "");
    if (amount === undefined) return limitAmountHelp;
    await (
      await deps.store()
    ).setDefaultMemberLimit({
      workspaceId,
      setBy: userId,
      setting: amount === null ? { kind: "none" } : { kind: "limit", amount },
    });
    return amount === null
      ? "Removed the default member limit. Members without their own limit have no monthly limit."
      : `Set the default monthly member limit to ${formatUsdCents(amount)}.`;
  }

  const member = readMember(first ?? "");
  if (!member) return "Mention the member, such as `usage limit @member 20`.";
  const amount = readLimitAmount(second ?? "");
  if (amount === undefined) return limitAmountHelp;
  const change = { workspaceId, memberId: member, setBy: userId, limit: amount };
  await (await deps.store()).setMemberLimit(change);
  return amount === null
    ? `Removed <@${member}>'s own limit. The workspace default applies.`
    : `Set <@${member}>'s monthly limit to ${formatUsdCents(amount)}.`;
}
