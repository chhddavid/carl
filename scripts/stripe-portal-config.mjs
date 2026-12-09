#!/usr/bin/env node
// Creates or updates Carl's dedicated Stripe Customer portal configuration: customers can update
// their card, see invoices and cancel at period end. They cannot cancel immediately, switch
// plans or change the quantity (a second seat would bill $78 for $39 of credits).
//
//   STRIPE_SECRET_KEY=sk_test_... node scripts/stripe-portal-config.mjs
//   STRIPE_SECRET_KEY=sk_live_... node scripts/stripe-portal-config.mjs --live   (at go-live)
//
// Prints the configuration id to set as STRIPE_PLAN_PORTAL_CONFIG_ID. It never touches the
// account's default configuration, which other products may use.
const key = process.env.STRIPE_SECRET_KEY ?? "";
const live = key.startsWith("sk_live_") || key.startsWith("rk_live_");
if (!key) throw new Error("Set STRIPE_SECRET_KEY");
if (live && !process.argv.includes("--live")) {
  throw new Error("This is a live key: pass --live to change the live account");
}

const TAG = "carl_plan_portal";
const api = async (method, path, params) => {
  const response = await fetch(`https://api.stripe.com/v1/${path}`, {
    method,
    headers: {
      authorization: `Bearer ${key}`,
      ...(params ? { "content-type": "application/x-www-form-urlencoded" } : {}),
    },
    ...(params ? { body: new URLSearchParams(params) } : {}),
  });
  const body = await response.json();
  if (!response.ok) throw new Error(`${method} ${path}: ${body.error?.message ?? response.status}`);
  return body;
};

const features = {
  "features[subscription_cancel][enabled]": "true",
  "features[subscription_cancel][mode]": "at_period_end",
  "features[subscription_cancel][proration_behavior]": "none",
  "features[subscription_update][enabled]": "false",
  "features[payment_method_update][enabled]": "true",
  "features[invoice_history][enabled]": "true",
  "features[customer_update][enabled]": "false",
};
const params = {
  ...features,
  [`metadata[${TAG}]`]: "1",
  "business_profile[headline]": "Carl plan",
};

const existing = (await api("GET", "billing_portal/configurations?limit=100")).data.find(
  (configuration) => configuration.metadata?.[TAG] === "1",
);
const configuration = existing
  ? await api("POST", `billing_portal/configurations/${existing.id}`, params)
  : await api("POST", "billing_portal/configurations", params);

const f = configuration.features;
const ok =
  f.subscription_cancel.enabled &&
  f.subscription_cancel.mode === "at_period_end" &&
  !f.subscription_update.enabled &&
  !f.customer_update.enabled;
if (!ok) throw new Error("The portal configuration does not match: check it in the dashboard");
console.log(
  `${live ? "live" : "test"} portal configuration: ${configuration.id} (${existing ? "updated" : "created"})`,
);
