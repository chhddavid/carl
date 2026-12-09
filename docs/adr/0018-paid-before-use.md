# 0018: Paid before use; we never carry a user's cost

- Status: Proposed
- Date: 2026-12-02
- Deciders: Maintainers
- Amends: [0008](0008-models-and-metering.md) (hosted billing), SCOPE capability 16 (free starter credits)
- Amended by: [0036](0036-hosted-plan.md) (the $39 plan, sign-up order, $10 minimum top-up)

## Context
Free starter credits invite abuse: every sign-up can spend our money on model tokens and sandbox time before we know who they are. Agent tasks also have open-ended cost, so a balance check before a call is not enough; a call can overspend the balance while it runs.

## Decision

### Sign-up (hosted, on `apps/web`)
1. Sign in with Slack.
2. Add to Slack, which links the workspace to the org.
3. Start the plan: a Stripe subscription Checkout for **$39 a month** per workspace (ADR 0036). Apple Pay, Google Pay and Link appear in Checkout, so paying is one click for most people. Carl works once the plan is paid.

Top-ups are optional extra credits: a Stripe Checkout for **$10, $25, $50 or a whole-dollar amount** (minimum $10, maximum $500). The card is saved for optional auto top-up with `payment_intent_data.setup_future_usage`.

Target: three clicks or fewer after Slack sign-in.

### No usage without a positive balance
- Before every model call, sandbox session or paid tool call, Carl **reserves the maximum possible cost** against the balance:
  - model calls: estimated input tokens plus `maxOutputTokens`, priced at the model's rates
  - sandbox sessions: the instance's rates times the session time limit
- `maxOutputTokens` and the sandbox runtime are **hard caps**, so the actual cost cannot exceed the reservation.
- Afterwards Carl **settles** to the actual cost and **releases** the remainder.
- The balance can never go below zero. The database enforces this with a `CHECK (available_micro_usd >= 0)` constraint, and the reserve is one atomic batch, so concurrent reservations cannot overdraw it.
- If a provider ever reports more usage than reserved, the charge is clamped to the reservation, the overrun is logged as an error, and we absorb it.

### Pricing
- Price = provider cost + a published fee, set by `CARL_FEE_BPS` (basis points). Hosted production charges 20% (`CARL_FEE_BPS=2000`), set in both Workers' hosted config.
- The smallest top-up must cover Stripe's fee out of our fee. Config parsing checks this at startup. With Stripe's US card fee of 2.9% + $0.30, a $10 top-up costs us $0.59, and a 10% fee on $10 of usage earns about $0.91 (the check passes from 627 basis points).
- Top-up credits are written **only** from a verified `checkout.session.completed` webhook with `payment_status = "paid"` (and `checkout.session.async_payment_succeeded`), idempotent by Checkout Session ID, or, for optional auto top-up (ADR 0035), a verified `payment_intent.succeeded` webhook for an auto top-up PaymentIntent, idempotent by PaymentIntent ID.

### Blocked countries
- Hosted checkout (credit packs and the plan) is refused when the visitor's IP country (Cloudflare `request.cf.country`, then `CF-IPCountry`) or the customer's saved billing address country is the United Arab Emirates (`AE`). The check runs before any Checkout Session is created. The card's issuing country is never used.
- Every attempt, created or refused, is saved in `checkout_attempts` with the detected IP country, which is also sent as Checkout metadata (`ip_country`).
- A first purchase only reveals the billing address inside Checkout, so a paid session with an `AE` billing address is refunded in full by the webhook and never credited.

### Ledger
- One ledger per org, in **integer micro-USD** (1 USD = 1,000,000). No floats anywhere in money code.
- Append-only, enforced by database triggers that reject updates and deletes.
- Entry kinds: `topup`, `reserve`, `settle`, `release`, `refund`, `grant`, `expire`.
- Every row records the member, the task, the price table version and an idempotency key.

### Two credit buckets
The org balance (`balances`) has two buckets, each with its own `CHECK (... >= 0)`:
- `included`: granted each paid billing cycle (`grant`), wiped when the next cycle is granted (`expire`). No rollover.
- `purchased`: top-ups. They never expire. A `refund` (payment reversal) takes from this bucket only.

A reservation spends `included` first, then `purchased`. The `ledger_entries.included_micro_usd` column records how much of a row moved in the included bucket, so a `settle` or `release` gives the unused part back to the bucket it came from. The split is computed inside the same D1 batch that writes it, so concurrent reservations cannot split a hold from a stale balance. If a cycle ends while a hold is open, the hold's unused included credits are not returned (they expired with the cycle); its purchased part is.

`D1LedgerRepository.balance()` returns the total of both buckets, `balances()` returns `{ included, purchased, total }`, and `renewIncluded()` writes the `expire` and `grant` rows of a new cycle in one batch, idempotent by invoice id. Auto top-up (ADR 0035) triggers on the total. Balances that existed before the buckets (migration 0008) moved to `purchased`.

### Limits and reports
Spend limits per member and usage reports (ADR 0011) sit on top of the balance. There is still no price on any message.

In hosted mode, the WorkspaceAgent checks the member limit, reserves in the D1 org ledger, and copies the same reserve entry into its own SQLite ledger, all in one serialized step. When the reservation settles or is released, it copies the terminal entry D1 recorded. The D1 org ledger stays the source of truth for money; the workspace copy is used only for member limits and reports.

### Self-host
The self-host `BillingGate` uses the same reservation flow and ledger against an optional monthly cap and per-member limits, with no balance and no Stripe.

## Consequences
- We never carry a user's model or sandbox cost.
- Reservations make Carl refuse a task that the balance cannot cover in the worst case, even if the actual cost would have fit. Sizing `maxOutputTokens` per task keeps this rare.
- The "balance never goes negative" invariant is the most important property in the codebase. It is covered by property tests and a coverage gate of 90% on metering and billing.

## Alternatives considered
- Free starter credits (SCOPE capability 16): good for distribution, but it pays for abuse.
- Postpaid monthly invoices: we would carry the cost and the bad debt.
- Checking the balance before a call without reserving: overspends on long or parallel tasks.
