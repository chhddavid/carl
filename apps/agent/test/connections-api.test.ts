import { memberId, orgId, workspaceId } from "@carl/core";
import { D1SlackInstallations, importTokenKey } from "@carl/slack";
import { setupNetwork } from "@msw/cloudflare";
import { applyD1Migrations, createExecutionContext } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { HttpResponse, http } from "msw";
import { afterAll, afterEach, beforeAll, beforeEach, expect, it } from "vitest";
import { z } from "zod";
import { ConnectionsApi } from "../src/connections-api.js";
import worker from "../src/index.js";

const network = setupNetwork();
const tavilyUrl = "https://mcp.tavily.com/mcp/";
const installer = memberId.parse("U_INSTALLER");
const posted: { method: string; channel: string; text: string }[] = [];

beforeAll(async () => {
  if (env.DB && env.TEST_MIGRATIONS) await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);
  network.enable();
});
afterEach(() => {
  network.resetHandlers();
});
afterAll(() => {
  network.disable();
});

beforeEach(() => {
  posted.length = 0;
  network.use(
    http.post<{ method: string }>("https://slack.com/api/:method", async ({ params, request }) => {
      const body = await request.formData();
      const field = (key: string) => z.string().safeParse(body.get(key)).data ?? "";
      posted.push({
        method: params.method,
        channel: field("channel"),
        text: field("text") || field("markdown_text"),
      });
      switch (params.method) {
        case "auth.test":
          return HttpResponse.json({ ok: true, user_id: "U_CARL", bot_id: "B_CARL" });
        case "users.info":
          return HttpResponse.json({ ok: true, user: { is_admin: field("user") === installer } });
        case "conversations.open":
          return HttpResponse.json({ ok: true, channel: { id: "D_INSTALLER" } });
        default:
          return HttpResponse.json({ ok: true, ts: "1.0" });
      }
    }),
    http.get(tavilyUrl, () => new HttpResponse(null, { status: 405 })),
    http.post(tavilyUrl, async ({ request }) => {
      const { id, method, params } = z
        .object({
          id: z.union([z.string(), z.number()]).optional(),
          method: z.string(),
          params: z.object({ protocolVersion: z.string().optional() }).optional(),
        })
        .parse(await request.json());
      const reply = (result: object) => HttpResponse.json({ jsonrpc: "2.0", id, result });
      if (method === "initialize")
        return reply({
          protocolVersion: params?.protocolVersion,
          capabilities: { tools: {} },
          serverInfo: { name: "fixture", version: "1.0" },
        });
      if (method === "tools/list")
        return reply({ tools: [{ name: "tavily_search", inputSchema: { type: "object" } }] });
      if (method === "notifications/initialized") return new HttpResponse(null, { status: 202 });
      return HttpResponse.json({
        jsonrpc: "2.0",
        id,
        error: { code: -32601, message: "Unknown method" },
      });
    }),
    http.all("*", () => HttpResponse.error()),
  );
});

async function install(name: string) {
  const team = workspaceId.parse(`T_WEB_${name}`);
  const org = orgId.parse(`web-${name}`);
  if (!env.DB) throw new Error("Expected D1");
  await env.DB.prepare("INSERT INTO orgs (id, created_at) VALUES (?, 0)").bind(org).run();
  const installations = new D1SlackInstallations(
    env.DB,
    await importTokenKey(env.SLACK_TOKEN_ENCRYPTION_KEY),
  );
  await installations.link(
    {
      teamId: team,
      orgId: org,
      botUserId: memberId.parse("U_CARL"),
      botToken: "xoxb-fixture-web",
      installerUserId: installer,
    },
    0,
  );
  return { team, org };
}

const api = () => new ConnectionsApi(createExecutionContext(), env);
const hosted = it.runIf(Boolean(env.DB));

it.runIf(!env.DB)("is off for self-hosted Carl, which has no web app", async () => {
  const caller = { workspaceId: "T_SELF", memberId: installer, orgId: "self" };
  await expect(api().list(caller)).resolves.toEqual({
    role: "ineligible",
    connections: [],
    notSetUp: [],
  });
});

hosted("serves only the workspace's own organization", async () => {
  const { team } = await install("other");
  const caller = { workspaceId: team, memberId: installer, orgId: "someone-else" };
  await expect(api().list(caller)).resolves.toEqual({
    role: "ineligible",
    connections: [],
    notSetUp: [],
  });
  await expect(
    api().run({ ...caller, action: { kind: "connect", target: "tavily", private: false } }),
  ).resolves.toEqual({ kind: "message", text: "Carl isn't installed in that Slack workspace." });
  await expect(
    api().list({ workspaceId: "T_WEB_MISSING", memberId: installer, orgId: "web-other" }),
  ).resolves.toEqual({ role: "ineligible", connections: [], notSetUp: [] });
});

hosted(
  "connects from the web, DMs the summary and returns the browser to the web app",
  async () => {
    const { team, org } = await install("connect");
    const caller = { workspaceId: team, memberId: installer, orgId: org };
    await expect(api().list(caller)).resolves.toEqual({
      role: "admin",
      connections: [],
      // No vendor OAuth apps are set in tests, so the presets that need one can't connect.
      notSetUp: ["hubspot", "asana", "gmail", "google-calendar", "google-drive"],
    });
    const started = await api().run({
      ...caller,
      action: { kind: "connect", target: "tavily", private: false },
    });
    if (started.kind !== "redirect") throw new Error("Expected a setup link");
    const token = new URL(started.url).pathname.split("/").at(-1) ?? "";
    const done = await worker.fetch(
      new Request(started.url, {
        method: "POST",
        headers: { origin: "null", "sec-fetch-site": "same-origin" },
        body: new URLSearchParams({ token, key: "fixture-tavily-key" }),
      }),
      env,
      createExecutionContext(),
    );
    const { connections } = await api().list(caller);
    const id = connections[0]?.id ?? "";
    expect(connections[0]).toMatchObject({ name: "Tavily", status: "active" });
    expect(done.status).toBe(302);
    expect(done.headers.get("location")).toBe(
      `${env.CARL_WEB_URL}/app/connections?team=${team}&connected=${id}`,
    );
    expect(posted.find(({ text }) => text.includes("is connected"))?.channel).toBe("D_INSTALLER");
    expect(posted.some(({ channel }) => channel === "web")).toBe(false);
  },
);

hosted(
  "lets a member connect a personal preset from the web, but not a workspace one",
  async () => {
    const { team, org } = await install("member");
    const caller = { workspaceId: team, memberId: memberId.parse("U_WEB_MEMBER"), orgId: org };
    await expect(api().list(caller)).resolves.toMatchObject({ role: "member", connections: [] });
    const connect = (target: string) =>
      api().run({ ...caller, action: { kind: "connect", target, private: false } });
    await expect(connect("tavily")).resolves.toEqual({
      kind: "message",
      text: "Only a Slack workspace admin or owner can do that.",
    });
    // Past the admin check: only the missing Google OAuth app stops a member's own Gmail here.
    await expect(connect("gmail")).resolves.toMatchObject({
      kind: "message",
      text: expect.stringContaining("Gmail isn't set up on this deployment") as unknown,
    });
  },
);
