import { UpstreamError } from "@carl/core";
import { afterEach, expect, it, vi } from "vitest";
import { BOT_SCOPES, exchangeInstallCode, slackInstallUrl } from "./index.js";

const request = {
  clientId: "fixture-client",
  clientSecret: "fixture-secret",
  code: "fixture-code",
  redirectUri: "https://example.test/slack/oauth/callback",
};

const slackReply = {
  ok: true,
  app_id: "AFIXTURE",
  is_enterprise_install: false,
  team: { id: "T_fixture", name: "Fixture workspace" },
  bot_user_id: "U_bot",
  access_token: "xoxb-fixture",
  token_type: "bot",
  authed_user: { id: "U_installer" },
  scope: "chat:write,app_mentions:read,im:write",
};

afterEach(() => vi.unstubAllGlobals());

it("requests only bot scopes and encodes the redirect URI and state", () => {
  const state = "fixture +& state";
  const url = slackInstallUrl({ ...request, state });
  expect(`${url.origin}${url.pathname}`).toBe("https://slack.com/oauth/v2/authorize");
  expect(Object.fromEntries(url.searchParams)).toEqual({
    client_id: request.clientId,
    scope: BOT_SCOPES.join(","),
    redirect_uri: request.redirectUri,
    state,
  });
});

it("exchanges an OAuth code through the Slack client", async () => {
  const fetcher = vi.fn<typeof fetch>(async (input, init) => {
    const outgoing = input instanceof Request ? input : new Request(input, init);
    expect(outgoing.url).toBe("https://slack.com/api/oauth.v2.access");
    expect(outgoing.method).toBe("POST");
    expect(outgoing.headers.get("authorization")).toBeNull();
    expect(Object.fromEntries(new URLSearchParams(await outgoing.text()))).toEqual({
      client_id: request.clientId,
      client_secret: request.clientSecret,
      code: request.code,
      redirect_uri: request.redirectUri,
    });
    return Response.json(slackReply);
  });
  vi.stubGlobal("fetch", fetcher);
  expect(await exchangeInstallCode(request)).toEqual({
    appId: "AFIXTURE",
    teamId: "T_fixture",
    teamName: "Fixture workspace",
    botUserId: "U_bot",
    botToken: "xoxb-fixture",
    installerUserId: "U_installer",
    scopes: ["chat:write", "app_mentions:read", "im:write"],
  });
  expect(fetcher).toHaveBeenCalledOnce();
});

it.each([
  ["Slack rejection", { ...slackReply, ok: false, error: "invalid_code" }],
  ["enterprise install", { ...slackReply, is_enterprise_install: true }],
  ["missing token", { ...slackReply, access_token: undefined }],
  ["invalid app ID", { ...slackReply, app_id: "not-an-app" }],
  ["user token", { ...slackReply, token_type: "user" }],
])("rejects a %s with no credentials in the error", async (_name, body) => {
  vi.stubGlobal("fetch", vi.fn<typeof fetch>().mockResolvedValue(Response.json(body)));
  await expect(exchangeInstallCode(request)).rejects.toEqual(
    new UpstreamError("Slack did not return a valid workspace bot install"),
  );
});

it("redacts the cause of a transport error", async () => {
  vi.stubGlobal("fetch", vi.fn<typeof fetch>().mockRejectedValue(new Error(request.clientSecret)));
  const exchange = exchangeInstallCode(request);
  await expect(exchange).rejects.toMatchObject({
    code: "upstream",
    message: "Slack OAuth code exchange failed",
  });
  await expect(exchange).rejects.not.toHaveProperty("cause");
});
