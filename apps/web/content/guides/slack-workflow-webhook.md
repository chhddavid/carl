# Start a Slack workflow from a webhook

A Slack workflow webhook starts a Workflow Builder automation when a service outside Slack sends an HTTP POST. For example, a build runner can tell Slack a staging deployment failed, and the workflow can post the details and wait for someone to take ownership. Choose **From a webhook** in Workflow Builder, declare the fields the sender will supply, and publish the workflow before connecting your live sender. [Slack's webhook setup](https://slack.com/help/articles/360041352714-Build-a-workflow--Create-a-workflow-that-starts-outside-of-Slack) · [Slack's guide to workflow steps and buttons](https://slack.com/help/articles/17542172840595-Build-a-workflow--Create-a-workflow-in-Slack/)

The easiest mistake is copying a Slack URL that does a different job. A Workflow Builder trigger uses `hooks.slack.com/triggers/` and accepts the variables you set up. A [Slack incoming webhook](/guides/slack-incoming-webhook) uses `hooks.slack.com/services/` and accepts a message payload for the channel bound to that URL. If all you need is a channel notification and the sender already formats it, choose the incoming webhook. Use the workflow trigger when you want the team to change what happens next in Slack without changing the sender. [Workflow trigger setup](https://slack.com/help/articles/360041352714-Build-a-workflow--Create-a-workflow-that-starts-outside-of-Slack) · [Incoming message webhooks](https://docs.slack.dev/messaging/sending-messages-using-incoming-webhooks/)

![Two paths from an external build event. A flat JSON POST to a Workflow Builder trigger starts a sequence of steps, while a message POST to an incoming webhook goes to its bound channel.](img/slack-workflow-webhook/two-webhook-paths.svg)

## 1. Decide what the sender will pass to Slack

Start with 1 event worth acting on. Slack’s automation playbook uses system status changes and deployment alerts as examples of when to start a workflow from an outside service. [Slack’s deployment alerts example](https://d34u8crftukxnk.cloudfront.net/slackpress/prod/sites/6/30-Ways-to-Automate-Work-in-Slack.pdf#page=22)

In this example, a build runner reports a terminal staging failure for `checkout-api` after its own retries are exhausted. The responder needs to know which service failed, the state of the run, and where to investigate. They don't need the entire build log. If the run page is restricted, linking to it preserves that access boundary instead of copying its contents into Slack.

Slack supports up to 20 custom webhook variables, with types for text, channel ID, user ID, and user email. Send a flat object and supply all the fields you declared. Your source might expose a nested `run` object or a numeric status. Pick the handful of values you need, give them stable top-level keys, and send strings for the text inputs. Compare the resulting request body to Slack's preview rather than guessing how it will be parsed. [Slack's variable types and payload preview](https://slack.com/help/articles/360041352714-Build-a-workflow--Create-a-workflow-that-starts-outside-of-Slack) · [Slack's developer guide to flattened strings](https://docs.slack.dev/tools/slack-github-action/sending-data-webhook-slack-workflow/)

| Variable   | Slack type | Synthetic value                     | Rule for the sender                                                                         |
| ---------- | ---------- | ----------------------------------- | ------------------------------------------------------------------------------------------- |
| `event_id` | Text       | `DEMO-101`                          | Keep this ID stable on another delivery of the same event.                                  |
| `service`  | Text       | `checkout-api`                      | Use a known service name rather than arbitrary input.                                       |
| `status`   | Text       | `failed`                            | Accept only agreed values. Start with `failed` and add recovery later if the team needs it. |
| `run_url`  | Text       | `https://example.com/runs/DEMO-101` | Link to the authorized source record using a known host.                                    |

Keep the destination fixed in the Slack message step, at least for the first rollout. A build event doesn't get to choose who sees it. If 2 teams must receive different data, configure known destinations and map the originating service to the right workflow or channel under your control. Leave optional details out of the contract until there's a reason to require them. If a field does become necessary, agree on what to send when the source has no value before changing the workflow. That decision belongs in the sender, not in an improvised Slack template.

## 2. Build the workflow in a test channel

Use a workspace where you have permission to create workflows and a channel where you have permission to post. Slack lists webhook workflows on paid plans, and workspace or organization policy can restrict who can build them. If other people can see the trigger and you can't, ask an admin to check the workflow creation and webhook trigger settings before building a workaround. [Slack's webhook availability](https://slack.com/help/articles/360041352714-Build-a-workflow--Create-a-workflow-that-starts-outside-of-Slack) · [Workflow Builder admin settings](https://slack.com/help/articles/360035822734-Manage-Workflow-Builder-access-and-features)

1. On Slack desktop, open **Agents & tools**, then under **Workflows** choose **New** and **Build Workflow**. If the sidebar uses **Tools** instead, check there or under **More**. Under **Choose an event**, select **From a webhook**. If Slack offers to generate a workflow with AI, configure this trigger manually. Slack does not support starting an AI-generated workflow with **From a webhook**. [Slack's desktop setup path](https://slack.com/help/articles/17542172840595-Build-a-workflow--Create-a-workflow-in-Slack/) · [Slack's AI-generated workflow trigger limits](https://slack.com/help/articles/32843655109395-Use-AI-to-build-Slack-workflows)
2. Add the 4 text variables from the table. After reviewing Slack's body preview, select **Done** and **Continue**. Reopen the trigger with its pencil icon to copy the request URL. Store it as a secret for the test sender. Anyone who has this URL can start the workflow, so don't paste it into a channel, issue, or repository. [Slack's trigger configuration and URL guidance](https://slack.com/help/articles/360041352714-Build-a-workflow--Create-a-workflow-that-starts-outside-of-Slack)
3. Add a message step and choose an approved destination such as `#build-alerts-test`. In the editor, use **Insert a variable** to place the 4 values in the message. Typing a placeholder as ordinary text won't substitute it. Draft the wording for the responder first, then insert the variables where they belong. [Slack's message steps and variable insertion](https://slack.com/help/articles/17542172840595-Build-a-workflow--Create-a-workflow-in-Slack/)
4. Open **Finish Up**, review the workflow details and permissions, then publish with the test destination still selected. Keep the sender disconnected until you're ready for a controlled POST. Add a backup workflow manager so someone else can investigate, edit, or unpublish it when you're away. [Slack's publishing and workflow manager guide](https://slack.com/help/articles/17542172840595-Build-a-workflow--Create-a-workflow-in-Slack/) · [Slack workflow management](https://slack.com/help/articles/15363614064275-Manage-workflows-in-Slack)

Here is the result to aim for. `DEMO-101` belongs in the message so the person on call can match what they see in Slack to what the sender recorded. If something fails later, the same reference gives both people a way to confirm they're investigating the same run.

> Staging build failed for checkout-api.
>
> Event DEMO-101 · Status failed
>
> Open https://example.com/runs/DEMO-101 and check the first failed smoke test.

## 3. Test the request and verify the resulting action

Run this fixture only against the published test workflow you manage. Load its URL into `SLACK_WORKFLOW_TEST_URL` using your normal secret mechanism. Avoid verbose command tracing with the URL present. The data below is synthetic, and the example domain is a placeholder for your build system. No request was sent for this guide.

```sh
: "${SLACK_WORKFLOW_TEST_URL:?Load the test trigger URL from your secret store}"
curl --silent --show-error --fail-with-body --include \
  -H 'Content-Type: application/json' \
  --data-binary @- "$SLACK_WORKFLOW_TEST_URL" <<'JSON'
{
  "event_id": "DEMO-101",
  "service": "checkout-api",
  "status": "failed",
  "run_url": "https://example.com/runs/DEMO-101"
}
JSON
```

A successful HTTP response is only the first check. Watch the test channel for exactly 1 message with `DEMO-101`, the right service name, and a complete link. Then check the Workflow Builder activity log for the matching run around the request time. On desktop, go to **Workflows**, select **Managed by you**, and open the workflow's menu to find **View activity log**. Workflow managers can filter by status and date and use **Details** to see where a run completed, paused, or failed. [Slack's webhook testing instructions](https://slack.com/help/articles/360041352714-Build-a-workflow--Create-a-workflow-that-starts-outside-of-Slack) · [Slack's workflow activity log](https://slack.com/help/articles/360055655493-View-workflow-activity-logs)

Now make a single negative test. Change `service` to `checkout-api-missing-id` and remove `event_id` entirely. Record the response and verify there is no message with that new marker. A bad request doesn't need to create a visible workflow run for the test to count. The point is to prove the complete request works and the incomplete one doesn't deliver an alert. If the incomplete test does post, compare the published trigger variables to the draft you thought you were running before changing the sender. [Slack's example of missing webhook variables](https://slack.com/help/articles/360041352714-Build-a-workflow--Create-a-workflow-that-starts-outside-of-Slack)

If the team wants the workflow to pause until someone acknowledges the failure, add that only after the simple route works. In a separate test, attach a continuation button and put a confirmation after it. Send `DEMO-102`, look for the pause in the activity log, then have a test responder click once. Confirm that the last step completes. Decide whether more than 1 person should be able to click before treating it as a claim button. Slack allows repeated clicks by default. Turn on **Single-click** if the first acknowledgment should disable the button, then try clicking again to verify it. [Slack's button setup](https://slack.com/help/articles/17542172840595-Build-a-workflow--Create-a-workflow-in-Slack/) · [Slack Workflow Builder FAQ](https://slack.com/intl/en-gb/help/articles/26800170438419-FAQ--Slack-Workflow-Builder)

## 4. Throttle deliveries and roll out to production

Slack's Workflow Builder help lists 1 request per second for webhook workflows. The developer rate table also lists 10 per minute for workflow webhook triggers, separate from incoming message webhooks. Slack does not reconcile the two figures on those pages. Start with the stricter rate instead of assuming 60 requests per minute will work. For a low-volume build feed, a single queue that starts no more than 1 request every 7 seconds leaves headroom. For a burst of 30 failures, that spacing takes over 3 minutes to dispatch the whole burst, so decide whether to send a digest or keep urgent alerts on a separate escalation path. [Slack's webhook workflow limit](https://slack.com/help/articles/360041352714-Build-a-workflow--Create-a-workflow-that-starts-outside-of-Slack) · [Slack developer rate table](https://docs.slack.dev/apis/web-api/rate-limits/)

Keep the state of each event in the sender or queue. For this example, treat a repeated `event_id` with the same status as the same delivery. If recovery should produce its own alert, make it a new event or include the transition in the deduplication key. That prevents deduplication from hiding the recovery. For a throttled response, wait for the sender's next eligible slot and honor `Retry-After` if the response includes it. If a request times out after it may have reached Slack, mark the delivery uncertain and check for the original event before replaying it. A timeout does not tell you that Slack failed to start the run. [Slack's rate-limit response guidance](https://docs.slack.dev/apis/web-api/rate-limits/)

Give production its own workflow and secret so test traffic can't accidentally reach the production channel. Record the workflow name, destination, primary and backup managers, and sender configuration key in the runbook. Leave the URL itself in your secret store. Publish the production workflow with its final destination and send 1 recognizable canary before turning on the normal event feed. Use the same checks as in the test. For the first few real events, compare what the sender accepted, what Slack ran, and what showed up in the channel.

To replace the endpoint, pause or queue the sender, test the replacement in isolation, then move the live route once. Keep only 1 live route for a given event. If the old URL was exposed, unpublish its workflow rather than assuming removing it from the sender cuts off access. If you're rolling back an ordinary change and the old endpoint is still safe, revert the sender to the previous verified route. Reconcile any queued or uncertain events by ID before replaying. [Slack's secret URL guidance](https://slack.com/help/articles/360041352714-Build-a-workflow--Create-a-workflow-that-starts-outside-of-Slack) · [Slack's unpublish controls](https://slack.com/help/articles/15363614064275-Manage-workflows-in-Slack)

## Troubleshoot from the sender to the channel

Look at all 3 records in order. Checking only the channel leaves you guessing about the request. Checking only the HTTP response can miss a failed message step. Record the event ID, send time, attempt number, and response status in the sender. Don't log the secret URL or store a raw copy of the input just to make debugging easier.

![Troubleshooting flow tracing one event ID through the sender's HTTP result, the Workflow Builder run and step details, and the destination channel message.](img/slack-workflow-webhook/verify-one-event.svg)

| What you see                             | Where to check first                     | What to do next                                                                                                                                                                                                                                                                                                           |
| ---------------------------------------- | ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **From a webhook** is missing            | Workspace plan and admin controls        | Ask an admin whether you can create webhook workflows. [Slack admin settings](https://slack.com/help/articles/360035822734-Manage-Workflow-Builder-access-and-features)                                                                                                                                                   |
| The POST fails and no message appears    | Sender URL, response body, and JSON keys | Compare with the published trigger URL and its body preview. Check for a `/services/` mix-up or a missing declared key. [Slack webhook setup](https://slack.com/help/articles/360041352714-Build-a-workflow--Create-a-workflow-that-starts-outside-of-Slack)                                                              |
| A run starts but the message step fails  | Run details and channel configuration    | Check the selected destination and posting permissions. Test again with a fresh ID after fixing the step. [Slack logs](https://slack.com/help/articles/360055655493-View-workflow-activity-logs) · [Slack step permissions](https://slack.com/help/articles/17542172840595-Build-a-workflow--Create-a-workflow-in-Slack/) |
| A message appears but the workflow stops | Status and details in Workflow Builder   | Distinguish an intentional wait for a button click from a later step error. [Slack logs](https://slack.com/help/articles/360055655493-View-workflow-activity-logs)                                                                                                                                                        |
| The same event appears twice             | Sender logs and active routes            | Look for a retry after an uncertain response or 2 senders handling the same event. Fix the route or deduplication before replaying.                                                                                                                                                                                       |

Use the [Workflow Builder form guide](/guides/slack-workflow-builder-form) when a person should supply the fields. If a form or webhook triggers a custom app and the follow-up goes missing, follow the [Slack bot troubleshooting checklist](/guides/slack-bot-not-responding).

## FAQ

### Can I use a workflow link instead of a webhook URL?

No. A Builder workflow that starts from a link is for people clicking inside Slack. Pasting that link into an HTTP sender or opening it in a browser does not substitute for the POST trigger. Use a webhook for external events and a link-triggered workflow for a person starting the process inside Slack. [Slack Workflow Builder FAQ](https://slack.com/intl/en-gb/help/articles/26800170438419-FAQ--Slack-Workflow-Builder)

### Can the webhook read nested JSON?

Workflow Builder webhook variables don't accept nested JSON. If the build runner emits `run.url`, map that value to the top-level `run_url` key before sending it. Slack's GitHub Action can flatten and stringify payload fields, but a small explicit mapping keeps you from sending the entire source event. [Slack webhook variable rules](https://slack.com/help/articles/360041352714-Build-a-workflow--Create-a-workflow-that-starts-outside-of-Slack) · [Slack's GitHub Action webhook guide](https://docs.slack.dev/tools/slack-github-action/sending-data-webhook-slack-workflow/)

### Can I export the workflow activity log?

Slack says you can't export the activity log, and the in-product view covers the last 90 days. If you need longer operational history, retain minimal delivery records on the sender side. A sender record is useful for tracing attempts, but it doesn't replace proof that the final Slack step ran. [Slack Workflow Builder FAQ](https://slack.com/intl/en-gb/help/articles/26800170438419-FAQ--Slack-Workflow-Builder) · [Slack activity log retention](https://slack.com/help/articles/360055655493-View-workflow-activity-logs)

### Is a workflow webhook the same as a bot that answers in Slack?

No. The webhook starts a defined sequence when an outside service sends a request. If you want someone in Slack to ask a follow-up and get a reply, use a conversational app alongside the workflow. Carl is live and documents app mentions and threaded replies in its Slack setup guide. Carl can also run its own task from a JSON webhook, but that uses a Carl URL rather than the Slack Workflow Builder URL you just created. [Carl's live site](https://hirecarl.com/) · [Carl's Slack setup guide](https://github.com/hirecarl/carl/blob/main/apps/agent/README.md#3-connect-slack) · [Carl's webhook schedules](https://github.com/hirecarl/carl/blob/main/apps/agent/README.md#webhook-triggers)
