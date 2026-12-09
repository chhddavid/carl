import {
  AutoTopUps,
  D1LedgerRepository,
  PaymentReversals,
  PlanBilling,
  handleStripeWebhook,
} from "@carl/billing";
import { parseStripeEnv, parseWebEnv } from "@carl/config";
import { createDb } from "@carl/db";
import { D1GitHubInstallations } from "@carl/github";
import { D1SlackInstallations, importTokenKey } from "@carl/slack";
import Stripe from "stripe";
import { createWebAuth, webAuth } from "./auth.js";
import { autoTopUpCharger, creditPayment } from "./auto-top-up.js";
import { billingLogger, logRequestError } from "./log.js";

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
    autoTopUps: new AutoTopUps(db),
    charger: () =>
      autoTopUpCharger(env, makeStripe(config.STRIPE_SECRET_KEY), config.CARL_FEE_BPS, now),
    installations: async () =>
      new D1SlackInstallations(env.DB, await importTokenKey(config.SLACK_TOKEN_ENCRYPTION_KEY)),
    ledger: new D1LedgerRepository(env.DB),
  };
}

export function stripeWebhook(request: Request, env: Bindings) {
  const config = parseStripeEnv(env);
  const stripe = makeStripe(config.STRIPE_SECRET_KEY);
  const charger = autoTopUpCharger(env, stripe, config.CARL_FEE_BPS);
  const ledger = new D1LedgerRepository(env.DB);
  const plan = new PlanBilling({
    stripe,
    db: createDb(env.DB),
    ledger,
    logger: billingLogger,
    planPriceId: config.STRIPE_PLAN_PRICE_ID,
  });
  return handleStripeWebhook(request, {
    stripe,
    webhookSecret: config.STRIPE_WEBHOOK_SECRET,
    logger: billingLogger,
    credit: creditPayment(env, config.CARL_FEE_BPS),
    autoTopUp: charger,
    plan,
    reversals: new PaymentReversals({
      stripe,
      d1: env.DB,
      ledger,
      stopAutoTopUp: (orgId, reason) => charger.stop(orgId, reason),
      logger: billingLogger,
      plan,
    }),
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
