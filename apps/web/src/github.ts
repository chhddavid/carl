import { UpstreamError } from "@carl/core";
import {
  GitHubInstallationConflictError,
  canLinkInstallation,
  exchangeOAuthCode,
  githubInstallUrl,
  userInstallations,
} from "@carl/github";
import { Hono } from "hono";
import { z } from "zod";
import { installState, requireInstaller } from "./install-state.js";
import type { InstallEnv } from "./install-state.js";
import { logRequestError } from "./log.js";

const installationId = z
  .string()
  .regex(/^[1-9]\d*$/)
  .transform(Number)
  .pipe(z.int().positive());

export function githubRoutes(now: () => number) {
  const routes = new Hono<InstallEnv>();
  const state = installState("github", now);

  routes.get("/install", requireInstaller, (context) => {
    const { github } = context.var.services();
    if (!github) return context.notFound();
    return context.redirect(githubInstallUrl(github.slug));
  });

  routes.get("/setup", requireInstaller, async (context) => {
    const { github } = context.var.services();
    if (!github) return context.notFound();
    const inputs = context.req.queries("installation_id");
    const id = installationId.safeParse(inputs?.[0]);
    if (!id.success || inputs?.length !== 1) {
      return context.redirect("/app?error=github-state");
    }
    const url = new URL("https://github.com/login/oauth/authorize");
    url.search = new URLSearchParams({
      client_id: github.clientId,
      redirect_uri: github.redirectUri,
      state: await state.create(context, id.data),
    }).toString();
    return context.redirect(url.href);
  });

  routes.get("/callback", state.clear, requireInstaller, async (context) => {
    const { github } = context.var.services();
    if (!github) return context.notFound();
    const query = await state.verify(context);
    if (query?.installationId === undefined) {
      return context.redirect("/app?error=github-state");
    }
    if (query.error === "access_denied") return context.redirect("/app?error=github-denied");
    if (query.error || !query.code) return context.redirect("/app?error=github-oauth");

    const { orgId, userId } = context.var.installer;
    try {
      const userToken = await exchangeOAuthCode({
        clientId: github.clientId,
        clientSecret: github.clientSecret,
        redirectUri: github.redirectUri,
        code: query.code,
      });
      const installation = (await userInstallations(userToken)).find(
        ({ app_id, id }) => String(app_id) === github.appId && query.installationId === id,
      );
      if (!installation?.account) return context.redirect("/app?error=github-none");
      const { account, id } = installation;
      if (!(await canLinkInstallation(account, userToken))) {
        const error = account.type === "Organization" ? "github-not-admin" : "github-none";
        return context.redirect(`/app?error=${error}`);
      }
      await github.installations.link({
        installationId: id,
        orgId,
        accountLogin: account.login,
        accountType: account.type,
        linkedBy: userId,
        linkedAt: now(),
      });
    } catch (error) {
      if (error instanceof GitHubInstallationConflictError) {
        return context.redirect("/app?error=github-conflict");
      }
      if (!(error instanceof UpstreamError)) throw error;
      logRequestError(error);
      return context.redirect("/app?error=github-oauth");
    }
    return context.redirect("/app?github=linked");
  });

  return routes;
}
