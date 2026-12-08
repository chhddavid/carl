import { D1LedgerRepository, HostedBillingGate, handleStripeWebhook } from "@carl/billing";
import { parseStripeEnv, parseWebEnv } from "@carl/config";
import { createDb } from "@carl/db";
import { D1GitHubInstallations } from "@carl/github";
import { D1SlackInstallations, importTokenKey } from "@carl/slack";
import Stripe from "stripe";
import { createWebAuth, webAuth } from "./auth.js";
import { billingLogger } from "./log.js";

interface Bindings {
  readonly DB: D1Database;
}

export interface WebEnv {
  Bindings: Bindings;
  Variables: { services: () => ReturnType<typeof webServices>; nonce: string };
}

const makeStripe = (key: string) => new Stripe(key, { httpClient: Stripe.createFetchHttpClient() });

export function webServices(env: Bindings, now: () => number) {
  const config = parseWebEnv(env);
  const db = createDb(env.DB);
  const {
    GITHUB_APP_ID: appId,
    GITHUB_APP_SLUG: slug,
    GITHUB_CLIENT_ID: clientId,
    GITHUB_CLIENT_SECRET: clientSecret,
  } = config;
  const github =
    appId && slug && clientId && clientSecret && config.GITHUB_APP_PRIVATE_KEY
      ? {
          appId,
          slug,
          clientId,
          clientSecret,
          redirectUri: `${config.BETTER_AUTH_URL}/github/callback`,
          installations: new D1GitHubInstallations(env.DB),
        }
      : undefined;
  return {
    config,
    db,
    github,
    auth: webAuth(db, createWebAuth(db, config, now)),
    stripe: () => makeStripe(config.STRIPE_SECRET_KEY),
    installations: async () =>
      new D1SlackInstallations(env.DB, await importTokenKey(config.SLACK_TOKEN_ENCRYPTION_KEY)),
    ledger: new D1LedgerRepository(env.DB),
  };
}

export function stripeWebhook(request: Request, env: Bindings) {
  const config = parseStripeEnv(env);
  const stripe = makeStripe(config.STRIPE_SECRET_KEY);
  const ledger = new D1LedgerRepository(env.DB);
  return handleStripeWebhook(request, {
    stripe,
    webhookSecret: config.STRIPE_WEBHOOK_SECRET,
    logger: billingLogger,
    credit: (orgId, payment) =>
      new HostedBillingGate({
        orgId,
        ledger,
        feeBps: config.CARL_FEE_BPS,
        logger: billingLogger,
      }).credit(payment),
  });
}
