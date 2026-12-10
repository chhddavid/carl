---
"@carl/agent": patch
"@carl/billing": patch
"@carl/config": patch
"@carl/core": patch
"@carl/db": patch
"@carl/metering": patch
"@carl/slack": patch
"@carl/web": patch
---

Billing fixes from the independent review: a task is charged by the mode (own key or credits) it started in, plan refunds and disputes take the cycle's credits back and end the plan, a second paid subscription is cancelled and refunded, the cycle's credits are granted once when switching back to credits, refused subscriptions never grant, free server time needs a paid plan, and receipts say when a charge is still settling.
