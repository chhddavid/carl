---
"@carl/agent": patch
"@carl/billing": patch
"@carl/db": patch
"@carl/web": patch
---

The own-key switch is per workspace: one workspace's admins no longer switch every workspace of the org, and the plan's included credits are only withheld once every workspace runs on its own key. The plan portal no longer creates a Stripe customer for an org that never had a plan, and the dashboard hides "Start the plan" while a paid Checkout waits for Stripe's webhook.
