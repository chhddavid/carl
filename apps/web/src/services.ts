import {
  AutoTopUps,
  D1LedgerRepository,
  PaymentReversals,
  PlanBilling,
  handleStripeWebhook,
} from "@carl/billing";
import type { WebhookScope } from "@carl/billing";
import { parseStripeEnv, parseWebEnv } from "@carl/config";
import { ConfigError } from "@carl/core";
import { createDb } from "@carl/db";
import { D1GitHubInstallations } from "@carl/github";
import { D1SlackInstallations, importTokenKey } from "@carl/slack";
import Stripe from "stripe";
import { purchaseParams, serverAnalytics } from "./analytics.js";
import { createWebAuth, webAuth } from "./auth.js";
import type { ConnectionsBinding } from "./connections-binding.js";
import { autoTopUpCharger, creditPayment } from "./auto-top-up.js";
import { billingLogger, logRequestError } from "./log.js";

interface Bindings {
  readonly DB: D1Database;
  readonly EDGE_SHARED_SECRET?: string;
  readonly FB_ORIGIN?: string;
  readonly CF_WEB_ANALYTICS_TOKEN?: string;
  readonly GA4_MEASUREMENT_ID?: string;
  readonly GA4_API_SECRET?: string;
  /** Hosted: the agent Worker's ConnectionsApi entrypoint, for the Connections page. */
  readonly CARL_AGENT?: ConnectionsBinding;
  /** Local previews only: pretend it is this date (ISO) to see scheduled guides. */
  readonly GUIDES_PREVIEW_DATE?: string;
}

export interface WebEnv {
  Bindings: Bindings;
  Variables: { services: () => ReturnType<typeof webServices>; nonce: string };
}

const makeStripe = (key: string) => new Stripe(key, { httpClient: Stripe.createFetchHttpClient() });

export function webServices(env: Bindings, now: () => number) {
  const config = parseWebEnv(env);
  const db = createDb(env.DB);
  const analytics = serverAnalytics(env, db, now);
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
    analytics,
    auth: webAuth(
      db,
      createWebAuth(db, config, now, (userId, headers) =>
        analytics.track({
          key: `sign_up:${userId}`,
          name: "sign_up",
          headers,
          params: { method: "Slack" },
        }),
      ),
    ),
    stripe: () => makeStripe(config.STRIPE_SECRET_KEY),
    // The plan's account: its own when configured, else the credits account.
    planStripe: () => makeStripe(planAccount(config)?.key ?? config.STRIPE_SECRET_KEY),
    planSplit: planAccount(config) !== undefined,
    autoTopUps: new AutoTopUps(db),
    charger: () =>
      autoTopUpCharger(env, makeStripe(config.STRIPE_SECRET_KEY), config.CARL_FEE_BPS, now),
    installations: async () =>
      new D1SlackInstallations(env.DB, await importTokenKey(config.SLACK_TOKEN_ENCRYPTION_KEY)),
    ledger: new D1LedgerRepository(env.DB),
    connections: env.CARL_AGENT,
  };
}

type StripeConfig = ReturnType<typeof parseStripeEnv>;

/**
 * The plan's Stripe account. Its own key and webhook secret together put the plan on a separate
 * account (CHGroup Credits keeps credits); with neither, one account serves both.
 */
function planAccount(config: StripeConfig) {
  const { STRIPE_PLAN_SECRET_KEY: key, STRIPE_PLAN_WEBHOOK_SECRET: webhookSecret } = config;
  if ((key === undefined) !== (webhookSecret === undefined)) {
    throw new ConfigError(["STRIPE_PLAN_SECRET_KEY", "STRIPE_PLAN_WEBHOOK_SECRET"]);
  }
  return key !== undefined && webhookSecret !== undefined ? { key, webhookSecret } : undefined;
}

function webhookWiring(env: Bindings, config: StripeConfig, stripe: Stripe) {
  const ledger = new D1LedgerRepository(env.DB);
  const analytics = serverAnalytics(env, createDb(env.DB));
  const plan = new PlanBilling({
    stripe,
    db: createDb(env.DB),
    ledger,
    logger: billingLogger,
    planPriceId: config.STRIPE_PLAN_PRICE_ID,
    // Each paid plan invoice, the first and every renewal, once it is verified and fulfilled.
    onPaid: (orgId, paid) =>
      analytics.track({
        key: `purchase:${paid.invoiceId}`,
        name: "purchase",
        orgId,
        params: purchaseParams(paid.invoiceId, paid.amountCents, { id: "plan", name: "Carl plan" }),
      }),
  });
  // Auto top-up bookkeeping lives on the credits account, whichever endpoint stops it.
  const charger = autoTopUpCharger(env, makeStripe(config.STRIPE_SECRET_KEY), config.CARL_FEE_BPS);
  const reversals = (scope: WebhookScope) =>
    new PaymentReversals({
      stripe,
      d1: env.DB,
      ledger,
      stopAutoTopUp: (orgId, reason) => charger.stop(orgId, reason),
      logger: billingLogger,
      scope,
      ...(scope === "credits" ? {} : { plan }),
    });
  // A credit pack or auto top-up, after the ledger has the verified payment. Once per payment.
  const credit = creditPayment(env, config.CARL_FEE_BPS);
  const creditAndTrack: typeof credit = async (orgId, payment) => {
    await credit(orgId, payment);
    await analytics.track({
      key: `purchase:${payment.sessionId}`,
      name: "purchase",
      orgId,
      params: purchaseParams(payment.sessionId, Number(BigInt(payment.amount) / 10_000n), {
        id: "credits",
        name: "Carl credits",
      }),
    });
  };
  return { plan, charger, reversals, credit: creditAndTrack };
}

/** Credits: packs, auto top-ups and their refunds. Also the plan when it shares the account. */
export function stripeWebhook(request: Request, env: Bindings) {
  const config = parseStripeEnv(env);
  const split = planAccount(config) !== undefined;
  const stripe = makeStripe(config.STRIPE_SECRET_KEY);
  const { plan, charger, reversals, credit } = webhookWiring(env, config, stripe);
  const scope = split ? "credits" : "all";
  return handleStripeWebhook(request, {
    stripe,
    scope,
    webhookSecret: config.STRIPE_WEBHOOK_SECRET,
    logger: billingLogger,
    credit,
    autoTopUp: charger,
    ...(split ? {} : { plan }),
    reversals: reversals(scope),
  });
}

/** The plan on its own Stripe account: subscriptions, invoices, plan refunds and disputes. */
export function planWebhook(request: Request, env: Bindings) {
  const config = parseStripeEnv(env);
  const account = planAccount(config);
  if (!account) return new Response("Not found", { status: 404 });
  const stripe = makeStripe(account.key);
  const { plan, reversals } = webhookWiring(env, config, stripe);
  return handleStripeWebhook(request, {
    stripe,
    scope: "plan",
    webhookSecret: account.webhookSecret,
    logger: billingLogger,
    credit: () => Promise.resolve(),
    plan,
    reversals: reversals("plan"),
  });
}

/** The cron sweep: charges organizations below their auto top-up threshold. */
export async function autoTopUpSweep(env: Bindings, now: () => number) {
  try {
    const config = parseStripeEnv(env);
    await autoTopUpCharger(
      env,
      makeStripe(config.STRIPE_SECRET_KEY),
      config.CARL_FEE_BPS,
      now,
    ).sweep();
  } catch (error) {
    logRequestError(error);
  }
}
