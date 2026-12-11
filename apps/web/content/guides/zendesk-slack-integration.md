# Zendesk Slack integration: set up ticket intake and alerts

The Zendesk Slack integration does 2 jobs that are easy to confuse. A Slack message can become a Zendesk ticket, with a receipt in the original thread. Separately, a Zendesk ticket trigger can notify a Slack channel when a ticket matches your rules. Test both. A ticket receipt proves that intake worked, but it doesn't prove the team that owns the queue got an alert. [Zendesk's guide to creating tickets in Slack](https://support.zendesk.com/hc/en-us/articles/4408843621530-Using-the-Slack-for-Zendesk-Support-integration) and [configuring Slack alerts](https://support.zendesk.com/hc/en-us/articles/4963959597594-Creating-and-managing-ticket-triggers-for-Slack)

![Diagram showing how a Slack message creates a Zendesk ticket and gets a thread receipt, while a separate trigger sends a matching ticket alert to the support queue](img/zendesk-slack-integration/intake-and-alerts.svg)

## Choose what you want Slack to do

Start with the event you care about and who needs to see it. An employee flagging a problem, an agent asking engineering for help, and a requester waiting for a resolution are 3 different audiences. Putting all 3 conversations in the same Slack channel makes it harder to know who owes the next reply.

| What you need                                                             | What to use                                                                                                                                                                                                           | Where to verify the result                                                                                  |
| ------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| Turn an existing Slack message into a tracked request                     | **Create a ticket** from the message menu. [Zendesk ticket intake](https://support.zendesk.com/hc/en-us/articles/4408843621530-Using-the-Slack-for-Zendesk-Support-integration)                                       | The original Slack thread gets a receipt. Open the Zendesk ticket to inspect the requester and description. |
| Tell an internal team an urgent ticket needs attention                    | A Zendesk ticket trigger with the **Slack integration** notification action. [Zendesk Slack triggers](https://support.zendesk.com/hc/en-us/articles/4963959597594-Creating-and-managing-ticket-triggers-for-Slack)    | The destination channel gets an alert only when the conditions match.                                       |
| Save one troubleshooting detail for other agents                          | **Add as internal note** from the ticket notification or a reply in its thread. [Zendesk internal notes](https://support.zendesk.com/hc/en-us/articles/4408843621530-Using-the-Slack-for-Zendesk-Support-integration) | Look for a private comment on the ticket.                                                                   |
| Ask engineering a question and keep the discussion attached to the ticket | A Slack **side conversation** started from Zendesk after an admin enables it. [Zendesk side conversations](https://support.zendesk.com/hc/en-us/articles/4408844202778-Using-side-conversations-for-Slack)            | Check the ticket's side conversation and the corresponding Slack thread.                                    |
| Let users open a request by messaging a Slack handle                      | The separate **Slack Direct Messages channel**. [Zendesk Slack Direct Messages](https://support.zendesk.com/hc/en-us/articles/4629038081306-Adding-the-Slack-Direct-Messages-channel)                                 | The DM produces a ticket that agents can answer from Zendesk Agent Workspace.                               |

For a first rollout, use the app to create tickets and 1 trigger to post urgent alerts. Add side conversations when a team needs a discussion recorded with the ticket, rather than a second place to check for every update. Keep ownership and the requester-facing response in Zendesk.

## 1. Connect the right account and workspace

Choose 2 internal Slack channels for the pilot, such as `#demo-support-intake` and `#demo-billing-queue`. Using different channels makes it obvious when the wrong delivery path worked. If you have an approved sandbox, use it for the first pass. Otherwise, make the test records clearly synthetic and check existing triggers and notifications before submitting any ticket.

1. In Zendesk **Admin Center**, go to **Apps and integrations > Integrations > Integrations**. Open the options menu next to Slack, choose **View**, then **Connect workspace**. The person connecting it needs Zendesk Support admin privileges and permission to install apps in the chosen Slack workspace.
2. On Slack's authorization screen, check the workspace name before clicking **Allow**. Choose **Set up in Zendesk Admin Center** afterward. Each installation connects 1 Zendesk account and 1 Slack workspace. Repeat for each intended pair, not for each channel. You can't install the integration into another company's workspace that you joined only as an external participant.
3. In each pilot channel, enter `/invite @Zendesk`. You can add the app to multiple public channels from Admin Center, but use the invite command for a private channel. Have the admin who will configure the trigger join the private destination as well. If there are channels with the same name across workspaces, write down the specific workspace and channel for each route.

[Zendesk installation and permissions](https://support.zendesk.com/hc/en-us/articles/4408833756698-Understanding-and-installing-the-Slack-for-Zendesk-Support-integration) and [channel configuration](https://support.zendesk.com/hc/en-us/articles/6894206691866-Configuring-the-Slack-for-Zendesk-Support-integration)

## 2. File a ticket from a Slack message

Use this synthetic scenario to test the intake path. In the intake channel, write `DEMO-18: the sample invoice download fails in the test portal.` Add a reply with the result of a second check, such as `The test invoice opens in preview, but Download PDF returns a blank page.` Use a controlled test requester and confirm any recipients or CCs before submitting. Existing Zendesk business rules can notify people independently of your Slack trigger. [Zendesk's ticket notification actions](https://support.zendesk.com/hc/en-us/articles/4408893545882-Ticket-trigger-conditions-and-actions-reference)

1. Hover over the first message and choose **More actions > Create a ticket**. Select the intended Zendesk subdomain if there's a choice.
2. Set a short subject that can safely appear in Slack, such as `DEMO-18: sample invoice does not download`. Check the requester explicitly. If the field is blank or Zendesk can't use the value, it can fall back to the Zendesk user who authorized the connection.
3. Review the description. The form starts with the selected message, not every reply in the Slack thread. Add the useful finding from the reply and remove anything that doesn't belong in a public ticket description. If the form offers an assignee, it selects a Zendesk group, not an individual agent.
4. Submit, then find the ticket receipt in the source thread. Follow it into Zendesk and compare the saved requester, group, description and account with what you intended. Record the ticket number for the rest of the test.

If there isn't an existing message, use `/zendesk` in a channel where the app is invited, or open Zendesk in Slack and use **Create a ticket** on its Home tab. For those routes, look in the app's **Messages** tab for the receipt instead of searching for a source thread. [Zendesk's ticket creation paths and requester behavior](https://support.zendesk.com/hc/en-us/articles/4408843621530-Using-the-Slack-for-Zendesk-Support-integration)

## 3. Route urgent tickets to the correct Slack queue

For the example, use a test Zendesk group called **Billing Pilot**. Start with alerts for tickets that are already **Urgent** when created. This gives you a clean test of the alert path before you add rules for tickets that become urgent later.

1. In **Admin Center > Objects and rules > Business rules > Triggers**, open the **Tickets** tab and add a trigger. Name it for its destination, such as `New urgent Billing Pilot ticket to #demo-billing-queue`, and select an existing trigger category or create one for Slack alerts.
2. Under **All**, add **Ticket | Is | Created**, **Priority | Is | Urgent**, and **Group | Is | Billing Pilot**. Using **All** makes it clear that every condition must be true. If another Zendesk rule assigns the group or priority during creation, check the routing rules' order and test that exact creation path as well.
3. Under actions, choose **Notify by > Zendesk integration > Slack integration**, then select the workspace and channel. Use the header and body to give a ticket reference and tell the team what to do. For example, `Urgent billing item. Queue owner: open the ticket and confirm who is handling it.` Review the default template and remove any placeholders that copy a requester, description or comment you don't want in Slack. Keep the ticket subject safe too if your notification includes it. Click **Create** when you are ready to test the rule. New triggers are active by default.

[Zendesk's Slack trigger setup](https://support.zendesk.com/hc/en-us/articles/4963959597594-Creating-and-managing-ticket-triggers-for-Slack), [general trigger setup](https://support.zendesk.com/hc/en-us/articles/4408886797466-Creating-ticket-triggers-for-automatic-ticket-updates-and-notifications) and [conditions and actions](https://support.zendesk.com/hc/en-us/articles/4408893545882-Ticket-trigger-conditions-and-actions-reference)

### Run a positive and a negative test

Use new test records for the first 3 rows. Keep the ticket number, the result in the original thread and the result in the destination channel in separate columns in your test notes. The outcomes below are expected, not results from an actual integration test.

| What to do                                                                      | What you should see                                                                                     |
| ------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| Create a Zendesk ticket with **Urgent** and **Billing Pilot** set before saving | 1 alert in the pilot billing channel. Open it and confirm it leads to the correct ticket.               |
| Create a **Normal** ticket in **Billing Pilot**                                 | No alert from this rule.                                                                                |
| Create an **Urgent** ticket in a different group                                | No alert from this rule.                                                                                |
| Edit the **Urgent** ticket from the first test                                  | No second alert from the creation-only rule.                                                            |
| File a new ticket via a Slack message                                           | A receipt in the source thread. A queue alert only if the new ticket also meets the trigger conditions. |

![Routing decision diagram showing urgent Billing Pilot tickets go to the pilot Slack queue at creation, while normal tickets, other groups and later edits do not](img/zendesk-slack-integration/alert-decision.svg)

### If tickets normally become urgent after intake

Use a separate update rule if agents set urgency during triage. To alert once when a ticket qualifies, use **Ticket | Is | Updated**, **Priority | Is | Urgent**, **Group | Is | Billing Pilot**, and **Tags | Contains none of the following | slack_billing_routed** under **All**. In the actions, add the Slack notification and **Add tags** with `slack_billing_routed`. If you keep the creation rule, let it add the same marker. Otherwise the first unrelated edit to a ticket created as Urgent could send another alert. Use **Add tags**, not **Set tags**, which replaces existing tags. [Zendesk trigger reference](https://support.zendesk.com/hc/en-us/articles/4408893545882-Ticket-trigger-conditions-and-actions-reference)

Retest with 1 ticket created as Urgent and 1 raised to Urgent later. Change a field unrelated to priority on each and confirm there's no repeat alert. This recipe is once per ticket while the marker remains, not once per escalation. The marker also isn't a delivery receipt. Check the actual channel before assuming an agent saw it.

## Troubleshoot the path that failed

| Symptom                                        | First check                                                                                                                                                                                                                                                                                                                                                                            |
| ---------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Create a ticket** is missing                 | Check app membership in the source channel. Try the Zendesk app's Home tab to distinguish a channel problem from an account connection problem. [Zendesk intake options](https://support.zendesk.com/hc/en-us/articles/4408843621530-Using-the-Slack-for-Zendesk-Support-integration)                                                                                                  |
| The ticket exists but no alert arrives         | Compare the stored priority and group with the trigger conditions, and confirm whether the qualifying values were present on creation or only on a later update. Look up the tickets the trigger fired on, then check the Slack destination. [Zendesk trigger activity](https://support.zendesk.com/hc/en-us/articles/7052410824730-How-can-I-identify-the-tickets-a-trigger-fired-on) |
| One private channel is missing from the picker | Confirm that both the app and the admin configuring the rule are members of that channel. Check the selected workspace before re-inviting anybody. [Zendesk channel picker rules](https://support.zendesk.com/hc/en-us/articles/4963959597594-Creating-and-managing-ticket-triggers-for-Slack)                                                                                         |
| The entire channel picker is missing           | Check whether Slack and Zendesk use the same primary email for the admin and whether that person has the necessary privileges in both systems. [Zendesk channel picker troubleshooting](https://support.zendesk.com/hc/en-us/articles/10445540944154-Why-doesn-t-the-Slack-channel-dropdown-appear-in-my-trigger-action)                                                               |
| You see 2 Slack posts for 1 ticket             | Check whether one is a source-thread receipt and the other is a routing alert. If both are alerts, look for overlapping triggers before changing the install. [Zendesk receipts and notification behavior](https://support.zendesk.com/hc/en-us/articles/4408843621530-Using-the-Slack-for-Zendesk-Support-integration)                                                                |

## Checklist before you expand the rollout

- The intake and alert routes have each passed independently. Unrelated or lower-priority tickets stay out of the alert channel.
- A queue owner opens a test alert and verifies access to the ticket. The owner knows where to assign it and where to reply to the requester.
- The trigger header, body and resulting Slack post expose only what the destination channel should see. Check both the source-thread receipt and the separate alert.
- One named admin knows which trigger to pause if it starts sending noisy or misrouted notifications. Widen the rollout one destination at a time.

If the problem is a long engineering thread, not ticket routing, ask for a short handoff with the reproduction steps, the last result and the next owner. [Carl](https://github.com/hirecarl/carl) is a self-hostable Slack teammate that can help catch up on a thread. Review the result against the thread, then save the relevant detail in Zendesk yourself. Carl isn't a replacement for the ticket or its alert trigger. Its code is public, with limits on competing commercial use. Each version becomes available under the open source Apache 2.0 license 2 years after release. [Carl's license terms](https://github.com/hirecarl/carl/blob/main/LICENSE)

Once a ticket needs engineering rather than intake, use the [support escalation template](/guides/slack-support-escalation). For repeated reports, apply the [bug triage template](/guides/slack-bug-triage-template). If a private ticket turns into a live event, keep the incident timeline in a separate [Slack response channel](/guides/slack-incident-management).

If the team also connects CRM deal updates, check the [HubSpot Slack integration](/guides/hubspot-slack-integration) in a separate channel.

## FAQ

### Can I reply to the customer, close the ticket or edit its fields from the Slack app?

Use Zendesk for requester-facing replies, closing tickets and editing fields in this workflow. **Add as internal note** creates an agent-visible comment, not a public reply. A reply typed into Slack can still be read by the people in that Slack channel. The separate Slack Direct Messages channel is for a different workflow where the agent replies from Zendesk to a Slack DM. [Zendesk's Slack app FAQ](https://support.zendesk.com/hc/en-us/articles/4408843621530-Using-the-Slack-for-Zendesk-Support-integration) and [Slack Direct Messages setup](https://support.zendesk.com/hc/en-us/articles/4629038081306-Adding-the-Slack-Direct-Messages-channel)

### Can an external user create a ticket in Slack Connect?

Yes, in an eligible shared channel where you've invited Zendesk. The external user mentions `@zendesk` and uses **Create a ticket**. They don't get the assignee field, and this route doesn't add the `created_from_slack` tag. If you use that tag in a view or rule, test Slack Connect separately instead of expecting it to behave like internal message intake. [Zendesk's Slack Connect instructions](https://support.zendesk.com/hc/en-us/articles/4408843621530-Using-the-Slack-for-Zendesk-Support-integration)

### Why did a Slack side conversation post but replies didn't come back?

Check how the channel is shared. Zendesk documents that a Slack side conversation can reach a channel shared across workspaces without the replies syncing back to the ticket. For the pilot, choose an internal channel and confirm the round trip before relying on it for escalations. Side conversations also need to be enabled for the connection. [Zendesk's Slack side conversation limits](https://support.zendesk.com/hc/en-us/articles/4408844202778-Using-side-conversations-for-Slack)
