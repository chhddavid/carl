# Slack AI pricing and the cost of adding Slackbot

Slack Pro already includes conversation summaries and huddle notes. **Business+ costs $15 per user per month when billed annually or $18 when billed monthly**, and includes **15 Slackbot messages per member per week**. If your US workspace already pays for Pro and has 20 billable members, Business+ adds **$185 a month on monthly billing or $1,860 a year on annual billing** at list price. If your workspace uses Salesforce Flex Credits for Slackbot, calculate that usage separately. [Slack pricing](https://slack.com/pricing) · [Slack's AI plan guide](https://slack.com/help/articles/25076892548883-Guide-to-AI-features-in-Slack) · [Slackbot limits](https://slack.com/help/articles/53579676130195-Slackbot-limits-and-credit-usage)

## What Slack AI includes by plan

These are US self-serve list prices checked December 10, 2026, before promotions, taxes, proration or contract terms. The annual column shows a monthly equivalent, not what Slack charges if you pay month to month. [Slack pricing and promotion terms](https://slack.com/pricing) · [Slack’s August 2026 monthly rates](https://slack.com/blog/compare/slack-vs-zoom)

| Slack plan  | Per user on monthly billing | Per user per month on annual billing | What you get for AI                                                                                                              |
| ----------- | --------------------------: | -----------------------------------: | -------------------------------------------------------------------------------------------------------------------------------- |
| Free        |                          $0 |                                   $0 | Slackbot may be available in a limited preview. No recurring included Slackbot allowance.                                        |
| Pro         |                       $8.75 |                                $7.25 | Conversation summaries and huddle notes. Slackbot itself is normally limited to a trial or preview.                              |
| Business+   |                         $18 |                                  $15 | 15 Slackbot messages per member per week, plus features such as recaps, file summaries, search answers and AI workflow features. |
| Enterprise+ |               Contact sales |                        Contact sales | No weekly or lifetime Slackbot message cap. Slack’s usage policy applies, and Slack flags possible limits for advanced features. |

[Slack pricing](https://slack.com/pricing) · [AI features by plan](https://slack.com/help/articles/25076892548883-Guide-to-AI-features-in-Slack) · [Slackbot allowance and usage policy](https://slack.com/help/articles/53579676130195-Slackbot-limits-and-credit-usage)

Name the actual job before comparing plans. Catching up on a thread with its built-in summary is different from asking Slackbot several follow-up questions about it. An AI step in Workflow Builder is a separate plan feature, too. Where Slackbot is available, Slack routes AI search answers through it. Flex Credits are for Slackbot consumption, not a way to unlock Business+ workflow steps on Pro. Check plan access and the admin setting for the precise feature you're trying to use. [Slack AI feature guide](https://slack.com/help/articles/25076892548883-Guide-to-AI-features-in-Slack) · [AI admin controls](https://slack.com/help/articles/28244420881555-Manage-access-to-AI-features-in-Slack) · [Flex Credits setup](https://slack.com/help/articles/54291336348051-Set-up-Flex-Credits-for-Slackbot-usage)

![Slack AI decision tree from the needed feature to the relevant subscription, Slackbot allowance, or metered actions](img/slack-ai-pricing/cost-path.svg)

## Set up the seat-cost worksheet from your bill

1. **Get the statement.** On Slack desktop, open **Admin > Manage billing > History**. Record the billed plan, currency, billing interval, current charges and renewal terms. If a promotion changes the rate partway through the year, write down both the promotional and renewal rates. Use list prices only as a stand-in if you don't yet have a quote. [Slack billing details](https://slack.com/help/articles/218915087-Manage-your-Slack-subscription-and-billing-details) · [Slack pricing terms](https://slack.com/pricing)
2. **Get the count.** On Pro or Business+, a Workspace Owner can open **Manage billing > Overview > Create Billable Members Report** and choose an end date. The report covers that date and the preceding 27 days. For self-serve accounts covered by Fair Billing, use billable active members, not everyone in the directory. Slack lists Multi-Channel Guests as billable and Single-Channel Guests as not billable under that policy. Check the report for the workspace or workspaces on the bill. [Billable Members Report](https://slack.com/help/articles/218915087-Manage-your-Slack-subscription-and-billing-details) · [Slack Fair Billing Policy](https://slack.com/help/articles/218915077-Slacks-fair-billing-policy-Slacks-fair-billing-policy)
3. **Compare like with like.** For monthly billing, multiply active members by the difference in monthly seat prices. With annual list prices quoted per month, multiply that difference by the seat count and then by 12. This gives a full-term comparison. If you're considering a mid-cycle switch, compare the checkout quotes for an immediate change and for your renewal date. [Slack pricing](https://slack.com/pricing) · [Slack plan changes](https://slack.com/help/articles/48764458651795-Change-or-cancel-your-paid-Slack-plan)

| Illustrative 20-person workspace |                      Pro |              Business+ | Upgrade cost |
| -------------------------------- | -----------------------: | ---------------------: | -----------: |
| Monthly billing for 1 full month |        20 × $8.75 = $175 |        20 × $18 = $360 |   $185/month |
| Annual billing for 1 full year   | 20 × $7.25 × 12 = $1,740 | 20 × $15 × 12 = $3,600 |  $1,860/year |

This example assumes all 20 members are billable for the full period on both plans, with no discounts, taxes or credits. If only 2 people need Slackbot, the seat-cost difference is still based on 20 billable members for this workspace upgrade. If you're already on Business+, the cost of staying on Business+ is your baseline, so don't add the Pro-to-Business+ upgrade again. [Slack Fair Billing Policy](https://slack.com/help/articles/218915077-Slacks-fair-billing-policy-Slacks-fair-billing-policy) · [Slack pricing](https://slack.com/pricing)

## Check whether anyone actually needs more messages

Business+ resets the allowance at 12 a.m. on Monday in each member's time zone. The 15 messages aren't pooled. If 2 people send 20 messages each while 18 send none, those 2 people each need 5 messages beyond their allowance. The other members' unused messages don't cover that. Even a low workspace total can hide a bottleneck for the people doing the work. [Slackbot limits and reset](https://slack.com/help/articles/53579676130195-Slackbot-limits-and-credit-usage)

For a 2-week pilot, have participants note when they first hit the limit, what they couldn't finish and whether waiting until Monday would matter. Record the type of work, not the underlying customer or employee data. For example, 5 blocked requests to find a thread can have a different impact than 5 blocked requests to finish customer decks. Business+ and Enterprise Slackbot analytics can give you aggregate adoption and message totals. Use participant observations for the cap and the wallet for billed actions. [Slack analytics dashboard](https://slack.com/help/articles/218407447-View-your-Slack-analytics-dashboard) · [Slackbot analytics definitions](https://slack.com/help/articles/360057638533-Understand-the-data-in-your-Slack-analytics-dashboard)

## Set up and verify Salesforce Flex Credits

Slack documents this route for eligible **Free, Pro and Business+** workspaces with Slackbot allowed, a connected Salesforce **Enterprise or Unlimited** organization and a **Digital Wallet that holds Flex Credits**. Salesforce supports metering against an eligible production org, not a sandbox. Slack’s pricing FAQ describes the purchase route for invoice plans. Confirm eligibility with Slack before budgeting for Flex on a self-serve card plan. If you have more than 1 connected org, first agree which one should pay and who will monitor its wallet. [Slack’s Flex purchase FAQ](https://slack.com/pricing) · [Slack setup and eligibility](https://slack.com/help/articles/54291336348051-Set-up-Flex-Credits-for-Slackbot-usage) · [Salesforce production billing rules](https://help.salesforce.com/s/articleView?id=slack.slack_billable_usage_types.htm&language=en_US&type=5)

1. **Salesforce Admin:** Open **Setup > Platform tools > Slack > Manage Slack Connection** and enable **Flex Credits for Slack** for the selected org.
2. **Slack Workspace Owner or Admin:** From desktop, open **Admin > Workspace settings > Settings > Slackbot**. Select **Edit** beside **Metered consumption**, pick the intended Salesforce org, and select **Connect**. If Salesforce hasn't approved it yet, use **Send Request** and follow up with its admin.
3. **Wallet reviewer:** From Salesforce’s App Launcher, open **Digital Wallet > Consumption Cards**. Find the Flex Credits card and record a baseline and time window. Ask for **View Consumption** permission if you can't see it. Once a member goes beyond their included message allowance, look for the Slackbot Standard and Advanced usage types. Keep that usage separate from other Salesforce products drawing from the wallet.
4. **To end the pilot:** In Slack's **Metered consumption** settings, choose **Turn Off** and confirm. The Salesforce Admin can also disable the setting at the org. Decide in advance who turns it off and when to review the last reported consumption.

[Slack's setup and opt-out steps](https://slack.com/help/articles/54291336348051-Set-up-Flex-Credits-for-Slackbot-usage) · [Salesforce Digital Wallet release note](https://help.salesforce.com/s/articleView?id=release-notes.rn_wallet_slackbot.htm&language=en_US&type=5) · [Salesforce billing details](https://help.salesforce.com/s/articleView?id=slack.slack_slackbot_billing_considerations.htm&language=en_US&type=5)

## Worked example: compare seats and credits without guessing your rate

Once your included Slackbot messages are exhausted and Flex metering applies, count **metered actions**, not messages. Salesforce's December 2, 2026 rate card lists **40 credits per Slackbot Standard Action** and **200 per Slackbot Advanced Action**. A request to find a thread and turn its findings into slides can generate both. Salesforce can group repeated tool calls for the same outcome, and Advanced Actions can bill in addition to Standard Actions. Use Slackbot's own rows on the rate card, not the values for other Salesforce actions. [Flex Credits rate card](https://www.salesforce.com/en-us/wp-content/uploads/sites/4/assets/pdf/Flex-Credits-Rate-Card-12.2.2026.pdf) · [Salesforce action billing rules](https://help.salesforce.com/s/articleView?id=slack.slack_billable_usage_types.htm&language=en_US&type=5)

Suppose your 20-person workspace is eligible for Flex on both plans, has exhausted the Pro preview, and expects the following **illustrative** metered actions in 1 full month. Assume **$0.01 per credit solely for this example**, not a Salesforce list price or a quote. Use your own order form for the actual rate. Under Business+ the weekly allowance covers some work, so the example applies fewer metered actions there. The action counts below aren't inferred by subtracting messages. They are separate inputs for each scenario. [Salesforce contract and consumption guidance](https://help.salesforce.com/s/articleView?id=slack.slack_slackbot_billing_considerations.htm&language=en_US&type=5)

| Monthly cost input                        |     Stay on Pro with Flex | Move to Business+ with Flex |
| ----------------------------------------- | ------------------------: | --------------------------: |
| Slack subscription                        |                      $175 |                        $360 |
| Metered Standard Actions                  | 440 × 40 = 17,600 credits |    120 × 40 = 4,800 credits |
| Metered Advanced Actions                  |  42 × 200 = 8,400 credits |    10 × 200 = 2,000 credits |
| Total metered credits                     |                    26,000 |                       6,800 |
| Value of consumed credits at example rate |                      $260 |                         $68 |
| Subscription plus value of credits        |                      $435 |                        $428 |

![Illustrative monthly comparison for 20 seats: Pro plus Flex totals $435, Business+ plus Flex totals $428, with a $7 gap](img/slack-ai-pricing/monthly-break-even.svg)

Business+ saves $192 of Flex consumption in this example, enough to offset the $185 upgrade by **$7**. At the example rate, breaking even requires saving **18,500 credits per month** ($185 ÷ $0.01). If Business+ users need 4 extra Advanced Actions in a month, that's 800 more credits or $8 at the illustrative rate. The $7 saving disappears. When the result is that close, repeat the comparison with a busier week and ask whether Business+ also provides a feature the team needs.

Keep cash outlay and consumption value on separate lines. With prepaid Flex Credits, the wallet can lose $68 worth of the balance even if there's no new $68 charge that month. Ask what that consumption means for your next purchase or renewal. If you don't have an eligible Salesforce org already, this worksheet doesn't include the cost of obtaining one. [Salesforce Digital Wallet and contract guidance](https://help.salesforce.com/s/articleView?id=slack.slack_slackbot_billing_considerations.htm&language=en_US&type=5) · [Slack Flex eligibility](https://slack.com/help/articles/54291336348051-Set-up-Flex-Credits-for-Slackbot-usage)

## Troubleshoot a missing feature or an unexpected estimate

| What you see                                                | Check next                                                                                                                                                                                                                                                                                                                                                                                                |
| ----------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Pro has huddle notes, but Slackbot stopped replying         | Check whether the preview is exhausted and whether a workspace admin allows Slackbot. Huddle notes aren't proof of ongoing Slackbot access. [Slackbot limits](https://slack.com/help/articles/53579676130195-Slackbot-limits-and-credit-usage) · [AI settings](https://slack.com/help/articles/28244420881555-Manage-access-to-AI-features-in-Slack)                                                      |
| The Salesforce org isn't selectable                         | Verify the edition, production connection, wallet eligibility and Salesforce admin approval. If Slack offers **Send Request**, approval isn't complete. [Slack setup](https://slack.com/help/articles/54291336348051-Set-up-Flex-Credits-for-Slackbot-usage) · [Salesforce billing requirements](https://help.salesforce.com/s/articleView?id=slack.slack_billable_usage_types.htm&language=en_US&type=5) |
| The wallet shows more cost than the message tally suggested | Compare Standard and Advanced usage for the same period. A metered turn can generate both, and Salesforce can charge a Standard Action for a turn without a premium tool. [Salesforce billable usage types](https://help.salesforce.com/s/articleView?id=slack.slack_billable_usage_types.htm&language=en_US&type=5)                                                                                      |
| Your first Slack bill doesn't match the seat calculation    | Compare the effective rate, active members, promotions and any partial-period adjustments before treating it as the recurring rate. [Slack billing details](https://slack.com/help/articles/218915087-Manage-your-Slack-subscription-and-billing-details) · [Fair Billing](https://slack.com/help/articles/218915077-Slacks-fair-billing-policy-Slacks-fair-billing-policy)                               |

## Checklist before changing plans

- Write down the exact feature, the users who need it and what they do when it's unavailable.
- Use the billable member count and the same period and currency for both plan costs.
- Confirm Salesforce eligibility, the wallet owner and the contract rate before estimating Flex spend.
- Compare Standard and Advanced actions separately. Test a heavier month before relying on a narrow saving.
- If the real job is a separate Slack app doing work in a thread, cost that app as a separate option. Carl publishes its source and documents a self-hosted setup with separate hosting and model-provider costs. Review its terms if your procurement policy requires an open source license. It isn't a way to buy Slack AI features or increase Slackbot allowances. [Carl self-hosted setup](https://github.com/hirecarl/carl/blob/main/apps/agent/README.md) · [Carl license terms](https://github.com/hirecarl/carl/blob/main/LICENSE) · [Slackbot limits](https://slack.com/help/articles/53579676130195-Slackbot-limits-and-credit-usage)

If an agent needs to handle more than native summaries, compare [Slack AI alternatives](/guides/slack-ai-alternative). Use the [Viktor worksheet](/guides/viktor-credits-explained) only for that vendor's separate credit model. To decide whether a recurring job needs an agent at all, see the [Slack reminder guide](/guides/slack-reminder-bot).

## FAQ

### Is Slack AI free, or do I need to pay extra on Pro?

Pro includes conversation summaries and huddle notes. Free and Pro may have a limited Slackbot trial or preview, not a recurring included Slackbot allowance. Business+ is the self-serve plan with a recurring included allowance. Eligible Free and Pro workspaces can use Flex Credits for additional Slackbot use. [Slack's AI guide](https://slack.com/help/articles/25076892548883-Guide-to-AI-features-in-Slack) · [Slackbot limits](https://slack.com/help/articles/53579676130195-Slackbot-limits-and-credit-usage)

### Can I buy Business+ for just the people who use Slackbot?

A self-serve Slack upgrade is for the workspace. Slack charges for active billable members under Fair Billing, not only those who use Slackbot. Check contract terms if you don't buy through Slack's self-serve billing. [Slack on individual upgrades](https://slack.com/help/articles/49004542253843-Can-I-upgrade-only-my-account-to-a-paid-plan) · [Slack Fair Billing Policy](https://slack.com/help/articles/218915077-Slacks-fair-billing-policy-Slacks-fair-billing-policy)

### Is 1 Slackbot message the same as 1 Flex Credit?

No. The included Business+ allowance counts messages. Flex metering counts billable actions after the allowance is used. A single message can trigger multiple actions, and Standard and Advanced Actions consume different numbers of credits. [Slackbot limits](https://slack.com/help/articles/53579676130195-Slackbot-limits-and-credit-usage) · [Salesforce rate card](https://www.salesforce.com/en-us/wp-content/uploads/sites/4/assets/pdf/Flex-Credits-Rate-Card-12.2.2026.pdf)

### What happens when Business+ users hit 15 messages?

Without eligible Flex metering enabled, they wait until their allowance resets at midnight on Monday in their time zone. With metering enabled, additional Slackbot use draws from the connected Salesforce org's Flex Credits. [Slackbot limits](https://slack.com/help/articles/53579676130195-Slackbot-limits-and-credit-usage) · [Slack Flex setup](https://slack.com/help/articles/54291336348051-Set-up-Flex-Credits-for-Slackbot-usage)
