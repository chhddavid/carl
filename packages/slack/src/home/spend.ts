import { formatUsdCents as usd } from "@carl/core";
import type { MicroUsd } from "@carl/core";
import { budgetLine, defaultLimitLine } from "../spend-lines.js";
import { actions, button, divider, header, section } from "./blocks.js";
import { HOME_ACTIONS } from "./ids.js";
import type { SpendHome } from "./types.js";
import type { HomeSection } from "./view.js";

const maxOverrides = 20;
const amount = (value: MicroUsd | undefined) => (value === undefined ? "none" : usd(value));

export function spendSection({ member, workspace }: SpendHome, isAdmin: boolean): HomeSection {
  const own = section(
    [
      `*Your spend this month:* ${usd(member.spent)}`,
      `*Your monthly limit:* ${amount(member.limit)}`,
      ...(member.remaining === undefined ? [] : [`*Remaining:* ${usd(member.remaining)}`]),
    ].join("\n"),
  );
  if (!isAdmin || !workspace) return [divider, header("Spend"), own];

  const { overrides, defaultLimit } = workspace;
  const listed = overrides
    .slice(0, maxOverrides)
    .map(({ memberId, limit }) => `• <@${memberId}> ${usd(limit)}`);
  const more =
    overrides.length > maxOverrides ? [`and ${String(overrides.length - maxOverrides)} more`] : [];
  return [
    divider,
    header("Spend"),
    own,
    section(
      [
        `*Workspace this month:* ${usd(workspace.month.total)}`,
        budgetLine(workspace.budget),
        defaultLimitLine(defaultLimit.setting, defaultLimit.effective),
      ].join("\n"),
    ),
    section(
      listed.length
        ? ["*Member limits:*", ...listed, ...more].join("\n")
        : "*Member limits:* none set.",
    ),
    actions(
      button("Set member limit", HOME_ACTIONS.openLimit),
      button("Set default limit", HOME_ACTIONS.openDefaultLimit),
    ),
  ];
}
