# 0038: Private task receipts

- Status: Proposed
- Date: 2026-12-09
- Deciders: Daniel
- Amends: [0011](0011-cost-visibility.md) (a price may appear in a private receipt)

## Context
The public line is "each task costs what the AI costs us, plus a flat 20%". Members should be able to see that for their own tasks without a price ever landing in a shared thread.

## Decision
- After every hosted task, Carl sends the member who asked a private (ephemeral) receipt built from the ledger rows for that task id: Model, Server time (its own line), Carl 20%, Total. Lines are rounded to 4 decimals and the total is the sum of the rounded lines.
- On own key the receipt reads Model "your key", server time "included", total $0.00.
- Waiting outcomes (an approval is pending) and scheduled prompts send no receipt. A failed send is logged and never fails the task.
- A charge that settles after the reply (a stopped model call) is not in the receipt yet, so such a receipt is labelled "Receipt so far" with "Total so far"; App Home's list is built from the ledger and shows the final figure.
- App Home lists the member's recent receipts (up to 8). Background knowledge work is not listed.
- The 20% shown is the total charged minus the sum of costs, so it follows `CARL_FEE_BPS` and always reconciles with the ledger.

## Consequences
- Pure function `buildReceipt` in `@carl/metering` is the single source; the thread message and App Home share `receiptLines`.
