# Set up a Slack channel for incident management

Open one Slack room for responders and put the authoritative incident link at the top. Then name who leads, who investigates and who communicates. The room helps people coordinate. Verify paging and ownership in the incident system and use the approved status channel for customer updates. [Slack incident response guidance](https://slack.com/intl/en-gb/blog/collaboration/incident-management-communication) · [PagerDuty incident workflow in Slack](https://docs.pagerduty.com/integrations/slack-integration-guide/slack-user-guide)

## Decide when an alert needs an incident room

A failed job alert can live in a service channel. An incident room earns its place when several people need to coordinate a decision under time pressure. Use the incident threshold your team already agreed on. If customer impact is uncertain but the evidence reaches that threshold, declare it and say what is still being assessed. Do not spend the response window arguing about the name of the room.

Write 3 destinations into the runbook in advance. The page or incident tool is for acknowledgment and ownership. The Slack response room is for investigation, decisions and timestamped checkpoints. The status page or designated customer channel is for approved updates. If people arrive by different paths, point them to the same incident ID so their evidence does not split into parallel records. [Slack's incident communication recommendations](https://slack.com/intl/en-gb/blog/collaboration/incident-management-communication)

## Open the room and name the roles

1. **Declare the incident in the approved system.** Follow your team's policy for severity and paging. In Slack, link the incident ID and state what responders should use to acknowledge.
2. **Choose the response channel.** Use the incident integration to link or create a channel where supported, or create one using your workspace's naming and access rules. If the incident involves private customer details, restrict the audience before posting evidence.
3. **Name an incident lead, investigator and communications owner.** A small team may assign multiple roles to the same person. Make it clear who can approve a rollback or close the incident.
4. **Pin the current state and source links.** Keep incident ID, severity, confirmed impact, next checkpoint, and a link to the authoritative dashboard or alert. Pin the brief from its message menu so it appears in the channel's **Pins** tab. On paid Slack plans, find **Pin to channel** under **Organize**. Add a timeline that somebody is responsible for updating. [Slack incident management guidance](https://slack.com/intl/en-gb/blog/collaboration/incident-management-communication) · [Slack's pinning instructions](https://slack.com/help/articles/32562841868307-Add-and-manage-tabs-in-channels-and-direct-messages)

A pinned incident brief might look like this. Replace these placeholders rather than assuming a tool will populate them.

```text
Incident: [link and ID] | Severity: [confirmed or assessing]
Lead: [name] | Investigation: [name] | Communications: [name]
Confirmed impact: [affected users or services, verified at time and zone]
Working theories: [separate from confirmed evidence]
Next checkpoint: [time and zone, who posts it]
Customer-facing state: [status page link or awaiting approved update]
```

### Make each role observable

| Role                 | First action in Slack                                            | What that person maintains                                |
| -------------------- | ---------------------------------------------------------------- | --------------------------------------------------------- |
| Incident lead        | Confirm the room and name the current priority                   | Decisions, response state, and who can approve mitigation |
| Investigation lead   | Post the first observed signal and link the controlled dashboard | Tests, mitigation proposals, and verification evidence    |
| Communications owner | Say when the next approved update is due                         | Internal or customer messaging on the scheduled route     |
| Timeline recorder    | Create or open the incident timeline and add the declared time   | Timestamped facts, decisions, and references              |

A small team can combine roles, but post whose responsibility each task is. If the person doing a mitigation is also writing customer updates, arrange backup before adding new work. Agree on a fallback for Slack itself being unavailable, such as a designated bridge and a paging-system note. Put the fallback in the runbook before an incident tests it. [Slack's incident communication roles](https://slack.com/intl/en-gb/blog/collaboration/incident-management-communication)

Use the main channel for the current state and important decisions. Put individual investigations under a clearly titled update when it helps keep them readable. Bring the result back to the main timeline before the next checkpoint. A decision hidden in a deep thread should not be the only indication that a rollback happened.

![An incident lead owns decisions, an investigator records evidence, and a communications owner handles approved updates.](img/slack-incident-management/response-roles.svg)

## Route alerts to responders, not to everyone

If your team uses PagerDuty, link its incident and check the actor’s permissions before using its Slack actions. For [Sentry alert routing](/guides/sentry-slack-integration), narrow the destination and conditions so responders don't ignore the channel. Send routine alerts to the service team's channel and open a response room for an incident that actually needs coordination. [PagerDuty Slack roles and actions](https://docs.pagerduty.com/integrations/slack-integration-guide) · [Sentry Slack alert routing](https://docs.sentry.io/integrations/notification-incidents/slack/)

Test with a dummy incident. Ask one responder to acknowledge it and another to find the escalation and latest impact evidence. Use the incident tool to verify the authoritative state, not just the channel message. If the wrong people see an alert, fix the routing and access at the source before opening the channel to more responders.

### Verify the alert path with a harmless exercise

Pick one service and create a drill using approved test data and recipients. In the incident tool, choose the test route rather than the production escalation policy. Start the exercise the same way the team expects to in real life, such as from the paging system or the configured Slack action. Confirm that the notification landed and identify the link that represents the actual incident. Follow that link to check the status and assigned responder. A Slack notification alone establishes only delivery. [PagerDuty's Slack workflows](https://docs.pagerduty.com/integrations/slack-integration-guide/slack-user-guide)

Have a designated responder acknowledge the test where they normally would. Check the incident tool for the expected state change. Then have a second person who isn't an admin join the response channel and look up the current impact, lead and next update without asking in chat. If they can see the channel but not the source dashboard, either arrange the appropriate access or reduce dependence on that source in the published brief.

Try the missing channel case separately. If a team starts incidents in Slack, test that path rather than concluding it behaves like an incident originating from PagerDuty. On a drill, open or link a room by the supported action and verify the link on both sides. Check automatic creation rules in the actual integration settings before you write “channel appears” in the runbook. PagerDuty allows admins to customize automatic creation, so a lower-priority drill may not create a room even when a higher-priority incident would. Record which settings the drill exercised. [PagerDuty's dedicated incident channels](https://docs.pagerduty.com/integrations/slack-integration-guide/slack-user-guide#dedicated-incident-channel) · [PagerDuty's 2026 release note](https://docs.pagerduty.com/get-started/release-notes#dedicated-incident-channels-now-rolling-out-for-all-pagerdutys-slack-app-customers)

## Keep the record usable during and after response

Separate observation, hypothesis and action in the timeline. For example, “error rate fell after rollback” is an observation, while “the new version caused the incident” is a hypothesis until somebody verifies it. Post agreed impact and the next checkpoint. If responsibility changes, have the incoming lead acknowledge the transfer and verify the owner in the incident tool.

At resolution, record the confirmed recovery signal and time, unresolved risks and follow-up owners. Make sure the actual incident record and any approved customer-facing update agree. An [AI agent for Slack](/guides/slack-ai-agent) can organize a sanitized timeline as a draft for review. Don't make its summary the official decision or have it infer a root cause that the incident lead hasn't confirmed.

For a fictional checkout slowdown, record this sequence: `14:10 UTC: latency rose, impact still being assessed. 14:17 UTC: rollback completed, cause unconfirmed. 14:25 UTC: latency returned to baseline, monitoring until 14:40 UTC.` Keep the room in **Monitoring** until the incident lead verifies the agreed recovery window. Have a second responder find the supporting graph and paging acknowledgement. The timeline is proposed, not a live incident. If the event began as a support ticket, keep its customer owner on the [support escalation](/guides/slack-support-escalation).

## Walk through the checkout slowdown

| Time      | Internal responder note                                                            | Safe communication decision                                                                     |
| --------- | ---------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| 14:10 UTC | Checkout latency exceeds the agreed threshold. Impact scope is being assessed.     | State the observed symptom. Don't claim all payment paths are down.                             |
| 14:17 UTC | Rollback completed. Continue checking latency and successful checkout attempts.    | Note mitigation was applied only if that is approved for the audience. Don't name a root cause. |
| 14:25 UTC | Latency returns to baseline. The lead wants evidence through 14:40.                | If publishing, describe monitoring rather than declaring resolution.                            |
| 14:40 UTC | The required recovery checks passed, or the incident lead names the remaining gap. | Publish resolution only when the approved recovery criteria are met.                            |

If the monitored checkout signal recovered but support still has new verified affected cases, the lead should reconcile the difference before resolving the response. Ask whether the dashboard covers those cases, which time window it uses, and whether the customer path was tested. Do not delete the earlier uncertainty from the timeline. Add the new confirmed evidence and supersede the prior status.

When a shift changes in mid-response, have the outgoing lead post the current status, the next decision and the time it is due. The incoming lead replies with acceptance, updates the owner in the incident tool where appropriate, and confirms the communications owner still knows the next public checkpoint. That is a handoff, not a notification that someone joined the room.

![During the example incident, checkout latency returns to baseline after a rollback. The team monitors it for 15 minutes and closes only if the agreed checks pass.](img/slack-incident-management/recovery-gates.svg)

Make the recovery gate part of the room brief before making a change. For the sample incident, the team wants 15 minutes of normal checkout latency and an approved synthetic checkout completed through the same path. Name who checks each result. If somebody asks to close before that time, the lead can point to the remaining test. If the team has to deviate, record who approved it and what risk remains. The timeline should show the decision and the evidence it used, not simply the word “resolved.”

## Fix common response-room failures

| Symptom                                                       | First action                                                                                                                   |
| ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Slack posts the alert but the on-call person wasn't paged     | Check delivery and escalation in the incident system. Keep ordinary Slack routing separate from paging.                        |
| Two rooms both claim to be current                            | Name the authoritative incident ID and primary room, then move or link decisions from the other room.                          |
| Updates say different things across Slack and the status page | Have the communications owner verify the latest approved state and correct both surfaces.                                      |
| Everyone is posting evidence but nobody is deciding           | Name the actual incident lead and give them the next decision and its time.                                                    |
| A tool summarizes the room but gets a cause wrong             | Remove or correct the unsupported inference. Check the source links and keep the latest human-approved timeline authoritative. |

At close, ask the recorder to leave the last confirmed state, the recovery evidence and the open follow-ups with owners. Ask a teammate who didn't attend to find the point where mitigation began and the point where recovery was confirmed. If those look like the same event, edit the timeline until the distinction is explicit.

Store active bugs with the [Slack bug triage template](/guides/slack-bug-triage-template). When the responders need a recap before handoff, check the [Slack thread summary guide](/guides/slack-thread-summary) against the incident timeline.

## FAQ

### Should I add customers to the incident room?

Use the communication process your organization approves. A public status page or separate partner communication channel can keep updates available without exposing raw traces, hypotheses, or internal assignments. If you use Slack Connect, check which organizations are in the channel before posting.

### Why wasn't a dedicated channel created when I declared the incident in Slack?

Some integrations have different rules for PagerDuty-originated and Slack-originated incidents. PagerDuty's Slack user guide says declaring an incident in Slack doesn't automatically create the dedicated channel using its naming conventions. Choose **Create or link channel** and then **Create a dedicated incident channel** if responders need their own room. Don't confuse that room with an existing notification channel. Test the declaration route your team actually uses. [PagerDuty's dedicated and notification channel instructions](https://docs.pagerduty.com/integrations/slack-integration-guide/slack-user-guide)

### Does a Slack message acknowledge the incident in my paging tool?

An ordinary reply like “looking” does not change PagerDuty's incident state. With the integration configured and your authorized account linked, use **Acknowledge** on the incident card or `/pd ack` in the dedicated incident channel. Verify the state in PagerDuty. [PagerDuty Slack incident actions](https://docs.pagerduty.com/integrations/slack-integration-guide/slack-user-guide#incident-card-actions)
