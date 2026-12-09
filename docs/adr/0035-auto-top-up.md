# 0035: Optional auto top-up for hosted credits

- Status: Proposed
- Date: 2026-12-08
- Deciders: Carl maintainers
- Amends: [0018](0018-paid-before-use.md) (hosted billing)

## Context

Hosted Carl is prepaid (ADR 0018). A team that runs out of credits mid-week stops until an admin buys another pack. Most teams would rather keep a small balance topped up automatically, as long as they stay in control of how much can be charged.

## Decision

### Paying first stays the rule
- Auto top-up only refills the prepaid balance. Reservations still need the full worst-case cost in the balance, the `balances_non_negative` CHECK still refuses anything else, and a run never starts on credit we have not been paid.
- Credits are written only for a `payment_intent.succeeded` webhook whose metadata says `product=carl` and `purpose=auto_top_up`, idempotent by PaymentIntent ID (`topup:<pi_id>`). Checkout PaymentIntents carry `product=carl` but no `purpose`, so they are ignored there and keep crediting from their session event.

### Saving the card
- Credit Checkout sets `setup_future_usage=off_session` only when an owner or admin pays, so a member's card never becomes the saved one. When a paid session is credited, the webhook reads its PaymentIntent and saves the card (brand, last 4, expiry, billing country) in `saved_cards`. The latest purchase's card is the one auto top-up charges.

### Settings (`auto_top_ups`)
- Off by default. Defaults when switched on: when the balance falls below **$5**, add **$25**, up to **$100 a month**.
- Whole dollars. Threshold $1 to $500; each top-up $5 to $500 (at least the smallest top-up, so it covers Stripe's fee) and at least the threshold, so one top-up lifts the balance back over it; monthly limit $5 to $5,000 and at least one top-up.
- Switching on needs a saved card and records who consented and when. From the web dashboard it also records the visitor's IP country; from Slack App Home there is none.
- Org owners and admins change it in the web dashboard; workspace admins change it in Slack App Home. Both write the same D1 row through `AutoTopUps`.

### Charging (`AutoTopUpCharger`)
- The web Worker's cron runs every minute and selects organizations with auto top-up on, a saved card, Carl still installed in a Slack workspace, a balance below their threshold and no open charge. Saving settings in the dashboard also checks at once.
- Before any PaymentIntent: no open charge, at most one charge per 5 minutes, this UTC month's open and credited charges plus this one within the monthly limit, and a billing country outside the blocked list (the Stripe customer's address, else the saved card's).
- The charge is one `charge_id` row in `auto_top_up_charges`, inserted as `pending` under a partial unique index that allows one open charge per organization, then an off-session, confirmed PaymentIntent with idempotency key `carl-auto-top-up:<charge_id>` and metadata `product=carl`, `purpose=auto_top_up`, `org_id`, `charge_id`.
- The PaymentIntent sets `receipt_email` from the Stripe customer, so Stripe emails a receipt. When the webhook credits it, admins get a Slack DM: "Carl added $X to your credits".
- A charge still `pending` after 10 minutes missed its webhook. With a PaymentIntent ID it is read back from Stripe: succeeded is credited with the same ledger key, failed closes it, and one still waiting on the cardholder (`requires_action`, `requires_confirmation`, `requires_capture`) closes as `needs_authentication`, since nobody is present to finish it. One still `processing` after 23 hours closes as `unconfirmed`. Without a PaymentIntent ID the charge is replayed with the same idempotency key within 23 hours, then closes as `unconfirmed`. A late success still credits through the webhook.

### Failures
- A declined card, a bank asking for authentication (3DS) or a card that can no longer be charged closes the charge, switches auto top-up off with the reason, and DMs the member who installed Carl in each of the organization's workspaces with a link to top up by hand. It never retries a card problem by itself; an admin turns it back on.
- Reaching the monthly limit skips the charge without switching off and DMs once per month. The next month starts fresh.
- Network or Stripe errors leave the charge open for the reconciliation above.

### Refunds and disputes
- `charge.refunded` and `charge.dispute.created` for a Carl payment (its PaymentIntent has `product=carl`) take back that payment's share of credits: what it credited (by `topup:<pi_id>` or `topup:<session_id>`) times the reversed share of the charge. A dispute after a partial refund counts the larger of the two.
- The debit is a `refund` ledger entry keyed `reversal:<charge_id>:<target>`, so a repeated event, or a later refund of a disputed charge, never debits twice. The balance never goes below zero; the shortfall is logged.
- Any reversal switches auto top-up off (`payment_reversed`) and DMs admins. A payment that was never credited (a blocked region's refund) changes nothing.

### Removing the card
- Owners and admins can remove the saved card from the dashboard. It is detached in Stripe, deleted from `saved_cards`, and auto top-up switches off until the next pack purchase saves a card again.

### Blocked countries
- The UAE block (ADR 0018) applies to auto top-up: switching it on is refused for an `AE` IP country or saved card billing country, and a charge is refused before any PaymentIntent when the customer's or the card's billing country is `AE`. A refused charge is kept as a `blocked` row with the country, as proof, and auto top-up switches off.

## Consequences
- Teams can keep Carl running without buying packs by hand, with a hard monthly ceiling they choose.
- Credits can lag a successful charge by the webhook's delay, usually seconds. The threshold exists so that the top-up lands before the balance is empty.
- The web Worker gains a one-minute cron. One D1 query per minute finds the organizations to charge.

## Alternatives considered
- Granting credits from the PaymentIntent response as well as the webhook: faster by seconds, but it adds a second grant path. The webhook stays the only grant path, with reconciliation as its backstop.
- Charging from the agent when a reservation fails: the agent would need the Stripe secret key, and the request that ran out of credits would wait on Stripe.
- Stripe Billing credit grants or invoices: heavier objects for a fixed-amount top-up with no discounts.
