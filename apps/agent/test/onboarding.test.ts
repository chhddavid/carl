import { mcpPreset, mcpPresets, memberId, presetNotSetUp, workspaceId } from "@carl/core";
import { connectLaterText } from "@carl/slack";
import { signSlackRequest } from "@carl/testing";
import { setupNetwork } from "@msw/cloudflare";
import { getAgentByName } from "agents";
import { createExecutionContext, waitOnExecutionContext } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { HttpResponse, http } from "msw";
import { afterAll, afterEach, beforeAll, beforeEach, expect, it } from "vitest";
import worker from "../src/index.js";

// Self-host resolves its install from auth.test once per token, so every test uses one team.
const team = workspaceId.parse("TONBOARD");
const admin = memberId.parse("U_ADMIN");
const member = memberId.parse("U_MEMBER");
const network = setupNetwork();
const requests: { method: string; body: URLSearchParams }[] = [];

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
  requests.length = 0;
  network.use(
    http.post<{ method: string }>("https://slack.com/api/:method", async ({ params, request }) => {
      const { method } = params;
      const body = new URLSearchParams(await request.text());
      requests.push({ method, body });
      switch (method) {
        case "users.info": {
          const id = body.get("user");
          return HttpResponse.json({ ok: true, user: { id, is_admin: id === admin } });
        }
        case "auth.test":
          return HttpResponse.json({
            ok: true,
            team_id: team,
            user_id: "UCARL",
            url: "https://carl-team.slack.com/",
          });
        case "conversations.open":
          return HttpResponse.json({ ok: true, channel: { id: "DWELCOME" } });
        case "chat.postMessage":
          return HttpResponse.json({ ok: true, ts: "1700000000.000200" });
        case "views.publish":
          return HttpResponse.json({ ok: true });
        default:
          throw new Error("Unexpected Slack API method");
      }
    }),
    http.all("*", () => HttpResponse.error()),
  );
});

async function interact(payload: unknown) {
  const body = `payload=${encodeURIComponent(JSON.stringify(payload))}`;
  const headers = await signSlackRequest(
    body,
    "fixture-signing-secret",
    Math.floor(Date.now() / 1_000),
  );
  headers.set("content-type", "application/x-www-form-urlencoded");
  const context = createExecutionContext();
  const response = await worker.fetch(
    new Request("https://carl.example.test/slack/interactivity", { method: "POST", body, headers }),
    env,
    context,
  );
  await waitOnExecutionContext(context);
  return response;
}

/** A click in the welcome DM: the container is the message. */
function welcomeClick(user: string, details: Record<string, unknown>) {
  return {
    type: "block_actions",
    team: { id: team },
    user: { id: user },
    trigger_id: "1337.42.trigger",
    actions: [details],
    container: {
      type: "message",
      channel_id: "DWELCOME",
      message_ts: "1700000000.000100",
      is_ephemeral: false,
    },
  };
}

function homeClick(user: string, details: Record<string, unknown>) {
  return {
    ...welcomeClick(user, details),
    container: { type: "view", view_id: "V_HOME" },
    view: { type: "home" },
  };
}

const pick = (channels: string[]) => ({
  action_id: "onboarding:channels",
  type: "multi_conversations_select",
  selected_conversations: channels,
});
const directMessages = () =>
  requests
    .filter(({ method }) => method === "chat.postMessage")
    .map(({ body }) => body.get("text") ?? "");
const chosen = async () => (await getAgentByName(env.WORKSPACE_AGENT, team)).learningChannels(team);

it("saves the channels the installer picks in the welcome DM and App Home", async () => {
  expect((await interact(welcomeClick(admin, pick(["CALPHA", "CBETA", "CALPHA"])))).status).toBe(
    200,
  );
  await expect(chosen()).resolves.toEqual(["CALPHA", "CBETA"]);
  expect(directMessages()).toEqual([]);

  const home = homeClick(admin, { ...pick(["CGAMMA"]), action_id: "home:learning:channels" });
  expect((await interact(home)).status).toBe(200);
  await expect(chosen()).resolves.toEqual(["CGAMMA"]);
  const view = requests.findLast(({ method }) => method === "views.publish")?.body.get("view");
  expect(view).toContain('"action_id":"home:learning:channels"');
  expect(view).toContain('"initial_conversations":["CGAMMA"]');
});

it("refuses channel and connection changes from a member who is not an admin", async () => {
  await interact(welcomeClick(admin, pick(["CKEEP"])));
  requests.length = 0;

  expect((await interact(welcomeClick(member, pick(["CMEMBER"])))).status).toBe(200);
  await interact(homeClick(member, { ...pick(["CMEMBER"]), action_id: "home:learning:channels" }));
  await interact(welcomeClick(member, { action_id: "onboarding:connect:linear", value: "linear" }));
  await expect(chosen()).resolves.toEqual(["CKEEP"]);
  const sent = directMessages();
  expect(sent).toHaveLength(2);
  expect(sent.every((text) => text.includes("Only workspace admins"))).toBe(true);
  expect(sent.join("\n")).not.toContain("/mcp/connect/");
});

it("starts the connect flow for every preset button and explains how to connect later", async () => {
  for (const preset of mcpPreset.options) {
    requests.length = 0;
    const click = welcomeClick(admin, { action_id: `onboarding:connect:${preset}`, value: preset });
    expect((await interact(click)).status).toBe(200);
    const [link] = directMessages();
    // The test deployment leaves Asana's pre-registered client unset.
    if (preset === "asana") {
      expect(link).toBe(presetNotSetUp("asana", {}));
      continue;
    }
    expect(link).toContain("https://carl.example.test/mcp/connect/");
    expect(link).toContain(`Connect ${mcpPresets[preset].name}`);
  }

  requests.length = 0;
  await interact(welcomeClick(admin, { action_id: "onboarding:skip" }));
  expect(directMessages()).toEqual([connectLaterText()]);
});

it("rejects a connect button for an unknown preset", async () => {
  const click = welcomeClick(admin, { action_id: "onboarding:connect:nope", value: "nope" });
  expect((await interact(click)).status).toBe(400);
  expect(directMessages()).toEqual([]);
});
