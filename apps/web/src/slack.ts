import { InstallationConflictError, UpstreamError } from "@carl/core";
import { exchangeInstallCode, sendWelcomeDm, slackErrorCode, slackInstallUrl } from "@carl/slack";
import type { D1SlackInstallations } from "@carl/slack";
import type { Context } from "hono";
import { Hono } from "hono";
import { installState, requireInstaller } from "./install-state.js";
import type { InstallEnv } from "./install-state.js";
import { logRequestError, logSlackWelcomeError } from "./log.js";

type Install = Awaited<ReturnType<typeof exchangeInstallCode>>;

async function welcomeInstaller(
  store: D1SlackInstallations,
  install: Install,
  dashboardUrl: string,
  claimedAt: number,
  channelLearning: boolean,
) {
  if (!(await store.claimWelcome(install.teamId, claimedAt))) return;
  try {
    await sendWelcomeDm({ ...install, dashboardUrl, channelLearning });
  } catch (error) {
    logSlackWelcomeError(slackErrorCode(error));
    await store.releaseWelcome(install.teamId, claimedAt);
  }
}

export function slackRoutes(now: () => number) {
  const routes = new Hono<InstallEnv>();
  const state = installState("slack", now);

  async function redirectToSlack(context: Context<InstallEnv>, learningConsent = false) {
    const { config } = context.var.services();
    const origin = config.BETTER_AUTH_URL;
    const url = slackInstallUrl({
      clientId: config.SLACK_CLIENT_ID,
      redirectUri: `${origin}/slack/oauth/callback`,
      state: await state.create(context, undefined, learningConsent),
    });
    return context.redirect(url.toString(), learningConsent ? 303 : 302);
  }

  routes.get("/install", requireInstaller, (context) => redirectToSlack(context));
  routes.post("/install", requireInstaller, async (context) => {
    const { config } = context.var.services();
    if (
      context.req.header("origin") !== config.BETTER_AUTH_URL ||
      (await context.req.parseBody()).channel_learning !== "allow"
    ) {
      return context.redirect("/app?error=slack-state", 303);
    }
    return redirectToSlack(context, true);
  });

  routes.get("/oauth/callback", state.clear, requireInstaller, async (context) => {
    const { analytics, config, installations } = context.var.services();
    const { orgId } = context.var.installer;
    const query = await state.verify(context);
    if (!query) return context.redirect("/app?error=slack-state");
    if (query.error === "access_denied") return context.redirect("/app?error=slack-denied");
    if (query.error || !query.code) return context.redirect("/app?error=slack-oauth");

    let install: Install;
    let store: D1SlackInstallations;
    let channelLearning: boolean;
    try {
      install = await exchangeInstallCode({
        clientId: config.SLACK_CLIENT_ID,
        clientSecret: config.SLACK_CLIENT_SECRET,
        code: query.code,
        redirectUri: `${config.BETTER_AUTH_URL}/slack/oauth/callback`,
      });
      store = await installations();
      channelLearning =
        query.learningConsent === true &&
        ["channels:read", "channels:join"].every((scope) => install.scopes.includes(scope));
      await store.link({ ...install, orgId, knowledgeConsent: channelLearning }, now());
    } catch (error) {
      if (error instanceof InstallationConflictError)
        return context.redirect("/app?error=slack-conflict");
      if (!(error instanceof UpstreamError)) throw error;
      logRequestError(error);
      return context.redirect("/app?error=slack-oauth");
    }
    const welcome = welcomeInstaller(
      store,
      install,
      `${config.BETTER_AUTH_URL}/app`,
      now(),
      channelLearning,
    ).catch(logRequestError);
    // Counted once per workspace, now that its link is stored.
    const counted = analytics.track({
      key: `add_to_slack:${install.teamId}`,
      name: "add_to_slack",
      headers: context.req.raw.headers,
      orgId,
    });
    const background = Promise.all([welcome, counted]);
    try {
      context.executionCtx.waitUntil(background);
    } catch {
      await background;
    }
    const params = new URLSearchParams({
      installed: "1",
      app: install.appId,
      team: install.teamId,
    });
    return context.redirect(`/app?${params.toString()}`);
  });

  return routes;
}
