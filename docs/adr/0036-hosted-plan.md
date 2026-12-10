# 0036: The hosted plan: $39 a month per workspace

- Status: Proposed
- Date: 2026-12-09
- Deciders: Daniel
- Amends: [0018](0018-paid-before-use.md) (sign-up, ledger buckets, minimum top-up), [0035](0035-auto-top-up.md) (minimum top-up)

## Context
Hosted Carl was prepaid packs only. The product is now one plan: $39 a month per workspace, with the monthly price returned as $39 of AI credits that reset each paid cycle, plus top-ups for anything beyond that. Every task still costs what the AI costs us plus a flat 20% (`CARL_FEE_BPS`).

## Decision

### One plan, paid at sign-up
- Sign-up order: sign in with Slack, **Add to Slack**, **start the plan** (Stripe subscription Checkout), then Carl works.
- The plan is one Stripe Price, read from config as `STRIPE_PLAN_PRICE_ID`. Nothing about it is hardcoded and the code never creates Stripe objects. Without it the dashboard cannot start the plan.
- Only organization owners and admins start the plan. A second plan is refused while one is working.
- The Checkout is created by `createPlanCheckout`. The subscription carries the same `org_id`, `product=carl` and `ip_country` metadata as a credit pack.

### Credits (see 0018, two buckets)
- The verified `invoice.paid` webhook for a subscription invoice with billing reason `subscription_create` or `subscription_cycle` calls `D1LedgerRepository.renewIncluded`: the leftover included credits expire, then `PLAN_INCLUDED_CREDITS` ($39) are granted, in one D1 batch. The ledger keys `expire:<invoice id>` and `grant:<invoice id>` make it idempotent by invoice, whatever the event id. Plan changes and one-off invoices never grant.
- Top-ups land in the purchased bucket and never expire. `MINIMUM_TOP_UP` is $10 (it was $5); the startup check that the 20% fee covers Stripe's fee on the smallest top-up still holds from a fee of 627 basis points.

### Subscription state
- A `subscriptions` row per Stripe subscription (`status`, `current_period_end`, `cancel_at_period_end`) is kept current by `invoice.paid` and `customer.subscription.created`, `updated` and `deleted`. The newest Stripe event wins, so a redelivered or reordered event cannot roll a row back. Only Carl's subscriptions (product tag or the configured price) of Carl's customers are recorded: the Stripe account is shared with other products.
- `planStatus(db, orgId)` is the one answer: `active` for Stripe status `active`, `trialing` or `past_due`; `inactive` for `canceled`, `unpaid`, `paused` or a region refusal; `none` before a first paid subscription. A failed renewal stays `past_due` while Stripe retries, and goes `inactive` when the retries end (`canceled` or `unpaid`). The agent gate that refuses tasks without an active plan is a later change; this one only exposes the status.
- Cancel (Stripe's billing portal, `POST /billing/plan/portal`) sets `cancel_at_period_end`: Carl works to `current_period_end`, with no proration refund. Purchased credits are kept either way.

### Blocked countries
- Same rule as credit packs (0018): the subscription Checkout is refused for an IP or saved billing country of `AE` before any session exists, and every attempt is logged in `checkout_attempts` (`kind = 'plan'`, with the IP country).
- A billing address that only Checkout reveals is caught by the webhooks. On `invoice.paid` (invoice address, else the Stripe customer's) or `checkout.session.completed` in subscription mode with an `AE` address, the subscription is cancelled without a final invoice, the first payment is refunded in full, no credits are granted (credits an earlier event already granted expire), and the row keeps `blocked_country`. A subscription Checkout is never credited as a top-up.

### Refunds, disputes and duplicates
- Plan payments are tagged (`purpose=plan`) on the PaymentIntent when the invoice is paid, and a refund or dispute is also traced through the invoice when the tag is missing. It takes back what is left of that cycle's included credits (never below zero, and only when that invoice is the newest grant), marks the plan reversed, cancels the subscription and stops auto top-up. A paid invoice never grants for a subscription that was refused for the UAE or reversed, whatever order the events arrive in.
- A second paid subscription for the same workspace is cancelled and refunded in full without a grant; the first one granted keeps the plan. Before opening a Checkout, Stripe is asked for an active, trialing, past due or incomplete subscription of the customer, and clicks within a minute share one session.
- The portal uses a dedicated configuration (`STRIPE_PLAN_PORTAL_CONFIG_ID`, made by `scripts/stripe-portal-config.mjs`) that only allows cancelling at period end.

## Consequences
- One price, one flow, and the same ledger invariants as before: the buckets cannot go negative and the only grant path is a verified invoice.
- Dashboard shows the plan status, renewal date, included credits left and purchased credits.
- Going live needs a Price in the live Stripe account and `STRIPE_PLAN_PRICE_ID`, and the Customer portal configured to allow cancelling at period end.

## Alternatives considered
- Granting credits from `checkout.session.completed`: the first cycle only, with no path for renewals.
- Credits as a Stripe Billing credit grant: a second balance to keep in step with our ledger.
- Prorated refunds on cancel: against the decision that a cancelled plan works to period end.

## Round 2 (billing bug hunt)
- One plan per workspace: the oldest Stripe subscription (`created`, then id) stays whatever the billing mode. The other is cancelled and fully refunded without a grant, whether it arrives before or after the older one. Carl's own refund (`subscriptions.refused_at`, or a blocked country) is not a customer's reversal: it stops no auto-reload, takes no credits and ends nothing.
- A partial refund takes back only its share of that cycle's included credits (cumulative over repeated refunds, never more than is left) and keeps the plan. A full refund or a dispute ends the plan as before. `charge.dispute.closed` with status `won` (and no refund on the payment) restores the plan until the end of the paid period and gives the clawed-back credits back, once. The Stripe subscription was cancelled when the dispute opened, so it does not renew.
- Checkout Sessions are created with Adaptive Pricing off, so the USD checks hold whatever the account setting says.
- The plan can run on its own Stripe account (`STRIPE_PLAN_SECRET_KEY`, `STRIPE_PLAN_WEBHOOK_SECRET`, webhook `/webhooks/stripe-plan`) while credits stay on the first account. Each endpoint ignores the other's events. An organization has a customer on each account (`orgs.plan_stripe_customer_id`).
