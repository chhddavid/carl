import { orgLedger } from "@carl/billing";
import { formatUsd, isBackgroundTask, workspaceId } from "@carl/core";
import { slackAppId } from "@carl/slack";
import { redirect } from "react-router";
import { z } from "zod";
import { entryUsd } from "./money-format.js";
import type { WebEnv } from "./services.js";

type Services = ReturnType<WebEnv["Variables"]["services"]>;

const statuses = z.object({
  checkout: z.enum(["success", "cancelled"]).optional(),
  autotopup: z.enum(["saved", "card-removed"]).optional(),
  installed: z.literal("1").optional(),
  github: z.literal("linked").optional(),
  error: z
    .enum([
      "not-allowed",
      "region",
      "slack-state",
      "slack-denied",
      "slack-oauth",
      "slack-conflict",
      "github-state",
      "github-denied",
      "github-oauth",
      "github-conflict",
      "github-none",
      "github-not-admin",
      "auto-top-up-card",
      "auto-top-up-invalid",
    ])
    .optional(),
});

const timestamp = z.string().regex(/^\d+$/).transform(Number).pipe(z.int().nonnegative());
const ledgerId = z.string().min(1).max(128);
const cursor = z.union([
  z.strictObject({ before: timestamp, id: ledgerId }).transform(({ before, id }) => ({
    before: { createdAt: before, id },
  })),
  z.strictObject({ after: timestamp, id: ledgerId }).transform(({ after, id }) => ({
    after: { createdAt: after, id },
  })),
  z.strictObject({}),
]);
const cursorParams = ["before", "after", "id"];
const slackDestination = z.object({ app: slackAppId, team: workspaceId });

export async function appPage(
  request: Request,
  { auth, ledger, installations, github, autoTopUps }: Services,
) {
  const session = await auth.session(request.headers);
  if (!session) return redirect("/");
  const active = session.org;
  const query = Object.fromEntries(new URL(request.url).searchParams);
  const parsed = statuses.safeParse(query);
  const status = parsed.success ? parsed.data : {};
  if (!active) return { ...status, active: null, slackUrl: undefined };
  const [balance, workspaces, repositories, autoTopUp] = await Promise.all([
    ledger.balance(active.id),
    installations().then((store) => store.listForOrg(active.id)),
    github?.installations.listForOrg(active.id),
    autoTopUps.view(active.id, Date.now()),
  ]);
  const destination = slackDestination.safeParse(query);
  const slackUrl =
    status.installed &&
    destination.success &&
    workspaces.some(({ teamId }) => teamId === destination.data.team)
      ? `https://slack.com/app_redirect?${new URLSearchParams(destination.data).toString()}`
      : undefined;
  return {
    ...status,
    slackUrl,
    active: {
      balance,
      workspaces,
      github: repositories,
      canInstall: active.canInstall,
      autoTopUp,
    },
  };
}

export async function usagePage(request: Request, { auth, db }: Services) {
  const session = await auth.session(request.headers);
  if (!session) return redirect("/");
  const active = session.org;
  if (!active) return redirect("/app?error=not-allowed");
  const query = new URL(request.url).searchParams;
  const page = cursor.safeParse(
    Object.fromEntries(
      cursorParams.filter((name) => query.has(name)).map((name) => [name, query.get(name)]),
    ),
  );
  if (!page.success) {
    return new Response("Invalid usage history cursor", { status: 400 });
  }
  const { entries, older, newer } = await orgLedger(db, active.id, {
    limit: 25,
    chargesOnly: true,
    ...page.data,
  });
  const link = (direction: "before" | "after", at?: { createdAt: number; id: string }) =>
    at && `?${direction}=${String(at.createdAt)}&id=${encodeURIComponent(at.id)}`;
  return {
    entries: entries.map((entry) => ({
      id: entry.id,
      createdAt: entry.createdAt,
      kind: entry.kind,
      label: entryLabel(entry),
      amount: `${entry.kind === "topup" ? "+" : "\u2212"}${entryUsd(entry.amount)}`,
      exact: formatUsd(entry.amount),
    })),
    older: link("before", older),
    newer: link("after", newer),
  };
}

/** What a customer sees for a ledger row: no member or task IDs. */
function entryLabel({ kind, taskId }: { kind: string; taskId: string | null }) {
  if (kind === "topup") return "Top-up";
  if (kind === "refund") return "Refund";
  return taskId && isBackgroundTask(taskId) ? "Channel learning" : "Reply in Slack";
}
