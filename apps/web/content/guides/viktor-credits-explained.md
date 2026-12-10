# Viktor AI pricing and credit budget worksheet

Viktor charges for a shared workspace credit pool, not for individual seats. The published self-serve rate is **$2.50 per 1,000 monthly credits**. The plans docs list $50 for 20,000 credits, and the public pricing page shows both $100 for 40,000 credits and $200 for 80,000 credits in different sections. Those are different allowances at the same rate. Viktor says the smallest plan offered to some workspaces is $100 a month. Check the plan picker to see what your workspace can buy. This guide covers the AI coworker at viktor.com. [Viktor pricing](https://viktor.com/pricing) · [Viktor plans and credits](https://viktor.com/docs/plans-and-credits)

| Monthly credits | Monthly price | What to check                                                                      |
| --------------: | ------------: | ---------------------------------------------------------------------------------- |
|          20,000 |           $50 | Listed in the plan docs. Check whether your workspace can select it.               |
|          30,000 |           $75 | Listed in the plan docs. Useful if measured usage barely exceeds 20,000.           |
|          40,000 |          $100 | One Team example on the public pricing page.                                       |
|          80,000 |          $200 | Another Team example on the pricing page and the next rate-limit band in the docs. |

New self-serve plans bill monthly. Enterprise has custom terms, so don't apply the self-serve table to a quote. If you already subscribe, open **Billing & Credits** as a workspace admin and look at the current plan and renewal date. Open the picker and check both the recurring price and the amount due today. Those are separate numbers when you change an existing subscription. [Viktor plans and credits](https://viktor.com/docs/plans-and-credits) · [Viktor pricing](https://viktor.com/pricing) · [Manage your subscription](https://viktor.com/docs/manage-subscription)

## What does a Viktor credit buy?

Credits measure the work Viktor does in conversations, scheduled routines and hosted Spaces. Some connected-app calls and media generation can add usage too. The pricing FAQ gives 50 to 100 credits as an example for a quick Slack question and 500 to 2,000 for deep research or multiple steps. Elsewhere on the page, the example labeled a quick task includes both a summary and CRM follow-up and is nearer 100 to 300. Treat these numbers as examples of different work, not a rate card for each prompt. [Viktor pricing FAQ](https://viktor.com/pricing#faq) · [Viktor credit optimization guide](https://viktor.com/blog/how-to-optimize-viktor-credits)

At the plan rate, 100 credits represent $0.25 of the allowance and 2,000 represent $5. Neither figure tells you what the next invoice will be. You already paid for the allowance, and if you exceed it, you might have to buy a whole pack or move to a larger plan. Track credits to understand consumption and dollars to understand purchases.

## Set up a 1-week pilot before choosing a plan

1. **Pick 3 tasks you'll repeat.** For a Slack pilot, try a short thread summary, a weekly status brief from named sources, and a more involved investigation. Pick one person to review each output. Write down what makes each run usable, such as a brief that includes blockers, an owner for each one, and links to the source threads.
2. **Record the billing dates and initial balance.** Open [Billing & Credits](https://app.viktor.com/settings/subscription) and note the renewal date and available credits. Keep different pools separate when you're on a paid plan. If you're piloting on Starter, measure the actual grant shown in Billing rather than assuming you'll receive the advertised maximum. [Plans and credits](https://viktor.com/docs/plans-and-credits)
3. **Run each task at least 3 times on representative inputs.** Include a quiet run and a busy one, such as a summary with an unusually long thread. Record the input scope, model setting if relevant, credit use, whether it passed review, and any follow-up needed. Compare the total credits to get an accepted result, including revisions. Otherwise, a cheap first answer that needs 3 fixes looks better than it is.
4. **Read the usage for the same period.** An admin can open workspace Usage and look at conversations and routines. Members can open Profile for their own usage. If the workspace doesn't break out a particular routine, isolate a few test runs and check the matching dates. Let daily integration charges settle and don't add drill-down rows on top of a total that already includes them. [Viktor usage guide](https://viktor.com/docs/check-usage) · [Viktor credit optimization guide](https://viktor.com/blog/how-to-optimize-viktor-credits)
5. **Convert the test into a month.** Use a typical observed cost per accepted result, then add a separate row for expensive exceptions. Count the actual dates in your billing period. A weekly brief can run 5 times in that period. Keep expected reuse separate from the cost of building a routine for the first time.

For example, don't start by asking for everything your sales team did this quarter. Give Viktor 1 Slack thread and a date range. Ask for decisions, owners, and unresolved questions, each with a link. Check that the summary doesn't turn a suggestion into a decision. Then try the same output format on a longer thread. The goal is to price work you'd actually keep, not a demo prompt.

## Worked example: the same workload can lead to different bills

Multiply **runs per billing period × credits per run** for each task. If you measure shared integration or hosting charges separately, add them once. The figures below are fictional, not tested Viktor costs. They assume no separate charges.

| Work                                  | Runs | Assumed credits per run | Total credits |
| ------------------------------------- | ---: | ----------------------: | ------------: |
| Slack questions and summaries         |   80 |                     150 |        12,000 |
| Weekly brief                          |    5 |                     600 |         3,000 |
| Issue triage                          |    4 |                     675 |         2,700 |
| **Typical period**                    |      |                         |    **17,700** |
| Extra investigations in a busy period |    3 |                   1,000 |         3,000 |
| **Busy period**                       |      |                         |    **20,700** |

Suppose the $50 plan is available and the workspace starts with no other credits. A typical period leaves 2,300 credits. If the busy period follows it, there are 22,300 credits at the start. The workspace spends the 2,300 rollover credits first, then uses 18,400 of its new 20,000 credits. It finishes with 1,600 unused plan credits eligible to roll again. The earlier rollover itself does not roll twice. Bought top-ups and reward credits are separate, non-expiring pools. [Viktor rollover and drawdown rules](https://viktor.com/docs/plans-and-credits)

![Two paths for a 20,700-credit busy period. With 2,300 credits carried in, 1,600 plan credits remain. Without rollover, the same work exceeds the 20,000-credit plan by 700.](img/viktor-credits-explained/rollover-math.svg)

Put the busy period first and the workspace is 700 credits short. Those credits represent $1.75 at the plan rate, but that's not the price of topping up. A 20,000-credit auto top-up costs $50 at that rate. If 1 pack triggers, the subscription plus the pack totals $100 before tax in that period, and 19,300 purchased credits remain after the example workload. A manual pack starts at the same credit quantity but costs more per credit. Look at several renewals before deciding whether a refill or a larger allowance would cost less. [Viktor top-up rules](https://viktor.com/docs/running-out-of-credits)

The ordering matters for that calculation. The next time you renew, current plan credits are still used before bought credits. Don't assume a large bought balance will get used just because you have it. Conversely, if the team routinely needs 22,000 credits and your picker offers 30,000 for $75, compare the cost of staying on the $50 plan plus occasional $50 refills over several months. Also compare what would happen if you left refills off and delayed some work. The larger plan buys more predictable headroom, but you might not need to buy that headroom every month. [Viktor drawdown order](https://viktor.com/docs/plans-and-credits) · [Auto top-up amounts and rates](https://viktor.com/docs/running-out-of-credits)

## Choose what happens when credits get low

| Billing choice              | When it makes sense                                                    | What can go wrong                                                                                                   |
| --------------------------- | ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| Both automatic settings off | A pilot or a team that can defer work until renewal                    | Work can pause once credits run out. Pick which routines can wait.                                                  |
| One-time top-up             | A surprise project that can't wait                                     | Bought credits don't expire, but the per-credit price is higher than the plan rate. Check the dialog before buying. |
| Auto top-ups                | Runs need to continue and you want to bound automatic refill purchases | A threshold can trigger a full pack before you run out. Payment failure or the top-up limit can stop refills.       |
| Auto-upgrade                | Regular growth makes a larger recurring allowance acceptable           | The next plan changes the recurring bill. Read the next tier in the prompt before enabling it.                      |

![Billing decision diagram showing that auto top-up acts below a chosen threshold, auto-upgrade acts when credits run out, and with both off you can intervene manually or wait for renewal.](img/viktor-credits-explained/low-balance-decisions.svg)

Auto top-up has 3 settings to check: the amount bought per refill, the credit balance that triggers it, and the maximum automatic top-up spend per billing cycle. The spending limit is not a cap on all workspace charges. Review auto-upgrade separately. Viktor documents that at the largest plan, auto-upgrade can add credits at the plan rate instead of moving up another tier. [Viktor run-out settings and eligibility](https://viktor.com/docs/running-out-of-credits)

## Troubleshoot a surprise charge or a stalled task

- **The balance fell while nobody was chatting.** In workspace Usage, sort activity by credits and look at scheduled runs, Spaces, and daily integration calls before blaming the last Slack conversation. If a scheduled summary runs hourly but the team reads it once a day, test a daily run and make sure it still includes everything people act on. [Viktor credit optimization guide](https://viktor.com/blog/how-to-optimize-viktor-credits)
- **Work stops even though credits remain.** Read the error. A tool call rate limit is different from an empty balance. Wait the stated window before retrying. If the same workload repeatedly hits the window, check whether a different rate-limit tier or a less bursty schedule addresses the problem. [Viktor rate limits](https://viktor.com/docs/plans-and-credits)
- **Auto top-ups were on, but no credits arrived.** Check the spend limit and payment status in Billing before retrying. If a charge already succeeded, confirm you're viewing the correct workspace and use the invoice to investigate rather than buying another pack. [Viktor top-up troubleshooting](https://viktor.com/docs/running-out-of-credits) · [Viktor invoice and payment settings](https://viktor.com/docs/manage-subscription)
- **A blocked request didn't resume after a refill.** The docs say an eligible saved request can replay only if credits return within 8 hours. Check the original thread before resending. If the task would change a record or send a notification, verify whether it already took that action. [Viktor credit recovery](https://viktor.com/docs/running-out-of-credits) · [Credit recovery release notes](https://viktor.com/changelog/2026-10-27-clearer-credit-recovery)

## Compare Viktor with running your own Slack agent

A managed workspace plan and a self-hosted tool use different meters. Compare them on the cost of delivering the same set of accepted outputs.

| Question                       | Viktor                                                                                                                                                                                  | Self-hosted Carl                                                                                                                                                                                                                                                                                                                                                                                                        |
| ------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| What do you budget?            | Monthly workspace plan plus applicable top-ups or upgrades. [Plans](https://viktor.com/docs/plans-and-credits)                                                                          | Model provider usage, Cloudflare hosting, and time to maintain the Slack agent. Carl's current license permits internal use and restricts competing commercial use. Each version becomes available under the Apache 2.0 open source license 2 years after release. [Carl setup](https://github.com/hirecarl/carl/blob/main/apps/agent/README.md) · [Carl's license](https://github.com/hirecarl/carl/blob/main/LICENSE) |
| What can you limit?            | Auto top-up spend is configured separately from auto-upgrade. Per-person spend limits are documented for Enterprise. [Billing controls](https://viktor.com/docs/running-out-of-credits) | Workspace and member limits cover Carl's metered model and sandbox usage. Budget external infrastructure separately. [Carl spend limits](https://github.com/hirecarl/carl/blob/main/apps/agent/README.md#5-set-spend-limits-or-switch-to-openrouter)                                                                                                                                                                    |
| What is the cost of switching? | Test that people and schedules get the outputs they need with the chosen connected tools. [Viktor usage](https://viktor.com/docs/check-usage)                                           | Test the same outputs after installing the Slack app and configuring a supported provider key. [Carl setup](https://github.com/hirecarl/carl/blob/main/apps/agent/README.md)                                                                                                                                                                                                                                            |

Keep review time in both columns. If the managed option returns a brief you can post as is but a self-hosted test needs regular editing, count that labor. Do the reverse for work you can verify faster on the self-hosted option. Don't convert a Viktor credit into another provider's token count.

## Before you pay

- Confirm the exact tier, allowance, renewal date and upfront price in the picker.
- Use measured typical and busy periods. List rollover separately and rerun the estimate without it.
- Identify who owns each routine, who reads it, and which runs can pause.
- Check both automatic purchase settings. If using refills, record the threshold, pack cost, and spend limit.
- Set a review after the first renewal. Check credits spent per usable result and any additional purchases.

If the credit bill is the reason to switch, use the [Viktor alternatives pilot](/guides/viktor-alternatives). For a separate native comparison, estimate [Slack AI pricing](/guides/slack-ai-pricing). If you plan to own the runtime, run the [Cloudflare setup test](/guides/self-hosted-slack-ai-bot) and count the time you spend maintaining it.

## FAQ

### Is Viktor free to try?

Viktor advertises up to $100 in starter credits. The grant depends on signup and doesn't renew monthly. The pricing FAQ says some accounts need a $1 card check first. Once starter credits run out, the workspace pauses until an admin selects a plan. [Viktor pricing FAQ](https://viktor.com/pricing#faq) · [Starter credit rules](https://viktor.com/docs/plans-and-credits)

### How many tasks can I run with 40,000 Viktor credits?

At an observed 200 credits per accepted task, 40,000 would buy about 200 such tasks. At 1,000 credits each, it would buy 40. Both assume no other usage. Subtract the credits you've reserved for routines and other work first, and use your measured workload rather than multiplying a vendor estimate by team size. [Viktor task examples](https://viktor.com/blog/ai-worker-pricing)

### Do unused credits expire?

Unused monthly plan credits roll into the next billing period and expire at its end if still unused. They are used before fresh plan credits. Bought top-ups and reward credits don't expire. [Viktor credit types](https://viktor.com/docs/plans-and-credits)

### Can I downgrade if the pilot uses fewer credits than expected?

An admin can select a lower tier in Billing. Viktor says the downgrade takes effect at the next renewal and the existing larger allowance stays in place until then. Check which plans the picker offers before budgeting the lower price. [Viktor subscription changes](https://viktor.com/docs/manage-subscription)
