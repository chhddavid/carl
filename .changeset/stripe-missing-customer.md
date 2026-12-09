---
"@carl/billing": patch
"@carl/web": patch
---

Replace a saved Stripe customer that Stripe no longer has, so checkout keeps working after a Stripe account change, and log Stripe failures with their type, code and request ID.
