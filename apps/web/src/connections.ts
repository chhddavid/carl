import { connectionId, memberId, mcpPreset, mcpPresets, workspaceId } from "@carl/core";
import type { McpPreset, MemberId, MemberRole } from "@carl/core";
import { account } from "@carl/db";
import { and, eq } from "drizzle-orm";
import { redirect } from "react-router";
import { z } from "zod";
import type { Action } from "./connections-binding.js";
import type { WebEnv } from "./services.js";

type Services = ReturnType<WebEnv["Variables"]["services"]>;

const outcome = z.object({
  team: workspaceId.optional(),
  connected: connectionId.optional(),
  failed: connectionId.optional(),
});
const form = z.discriminatedUnion("intent", [
  z.object({
    intent: z.literal("connect"),
    team: workspaceId,
    target: z.union([mcpPreset, z.url({ protocol: /^https$/ }).max(2_048)]),
    private: z.literal("on").optional(),
  }),
  z.object({ intent: z.enum(["reconnect", "disconnect"]), team: workspaceId, id: connectionId }),
]);

/** Carl's replies are written for Slack. On the web they are plain text. */
function plainText(slack: string) {
  return slack
    .replaceAll("`", "")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&amp;", "&");
}

/** The member's Slack user ID, from their "Sign in with Slack" account. */
async function slackMember({ db }: Services, userId: string): Promise<MemberId | undefined> {
  const row = await db
    .select({ accountId: account.accountId })
    .from(account)
    .where(and(eq(account.userId, userId), eq(account.providerId, "slack")))
    .get();
  return memberId.safeParse(row?.accountId).data;
}

/** The signed-in member, their organization's Slack workspaces and the chosen one. */
async function signedIn(request: Request, services: Services, team?: string) {
  const session = await services.auth.session(request.headers);
  if (!session) return redirect("/");
  if (!session.org) return redirect("/app?error=not-allowed");
  const workspaces = await (await services.installations()).listForOrg(session.org.id);
  const chosen = workspaces.find(({ teamId }) => teamId === team) ?? workspaces[0];
  const member = await slackMember(services, session.userId);
  return { org: session.org.id, workspaces, chosen, member };
}

const presetCatalog = mcpPreset.options.map((preset) => ({
  preset,
  name: mcpPresets[preset].name,
  capabilities: mcpPresets[preset].capabilities,
  auth: mcpPresets[preset].auth,
  private: mcpPresets[preset].private ?? false,
}));

/**
 * Each preset, and whether this member may connect it: an admin any preset, any full member a
 * personal one such as Gmail, for themselves. Never one this deployment can't sign in to.
 */
function presetsFor(role: MemberRole, notSetUp: readonly McpPreset[]) {
  return presetCatalog.map((preset) => ({
    ...preset,
    connectable:
      (role === "admin" || (role === "member" && preset.private)) &&
      !notSetUp.includes(preset.preset),
  }));
}

export async function connectionsPage(request: Request, services: Services) {
  const query = outcome.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  const { team, connected, failed } = query.success ? query.data : {};
  const context = await signedIn(request, services, team);
  if (context instanceof Response) return context;
  const { org, workspaces, chosen, member } = context;
  const base = {
    workspaces: workspaces.map(({ teamId, teamName }) => ({
      teamId,
      teamName: teamName ?? teamId,
    })),
    team: chosen?.teamId,
  };
  const none: { readonly connected?: string; readonly failed?: string } = {};
  const allSetUp: readonly McpPreset[] = [];
  const binding = services.connections;
  if (!binding || !chosen || !member) {
    return {
      ...base,
      ...none,
      available: Boolean(binding),
      presets: presetsFor("ineligible", allSetUp),
      role: "ineligible" as const,
      connections: [],
      notSetUp: allSetUp,
    };
  }
  const listed = await binding.list({ workspaceId: chosen.teamId, memberId: member, orgId: org });
  const named = (id?: string) => listed.connections.find((row) => row.id === id)?.name;
  return {
    ...base,
    available: true,
    presets: presetsFor(listed.role, listed.notSetUp),
    role: listed.role,
    connections: listed.connections,
    notSetUp: listed.notSetUp,
    connected: listed.connections.some((row) => row.id === connected && row.status === "active")
      ? named(connected)
      : undefined,
    failed: named(failed),
  };
}

/** Connect, reconnect or disconnect: same-origin forms from signed-in Slack members. */
export async function connectionsAction(request: Request, services: Services) {
  if (request.headers.get("Origin") !== services.config.BETTER_AUTH_URL) {
    return new Response("Invalid request origin", { status: 403 });
  }
  const fields = form.safeParse(Object.fromEntries(await request.formData()));
  if (!fields.success)
    return { notice: "Choose a service, or enter a public HTTPS MCP server URL." };
  const context = await signedIn(request, services, fields.data.team);
  if (context instanceof Response) return context;
  const { org, chosen, member } = context;
  const binding = services.connections;
  if (!binding) return { notice: "Connections aren't available right now. Use Slack instead." };
  if (chosen?.teamId !== fields.data.team || !member) {
    return { notice: "Sign in with the Slack account you use in that workspace." };
  }
  const data = fields.data;
  const action: Action =
    data.intent === "connect"
      ? { kind: "connect", target: data.target, private: data.private === "on" }
      : { kind: data.intent, id: data.id };
  const result = await binding.run({
    workspaceId: chosen.teamId,
    memberId: member,
    orgId: org,
    action,
  });
  if (result.kind === "redirect") return redirect(result.url, 303);
  return { notice: plainText(result.text) };
}
