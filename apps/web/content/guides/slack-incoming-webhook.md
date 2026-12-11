# How to send a message with a Slack incoming webhook

Use a Slack incoming webhook when your service already knows what happened and needs to report it to a fixed channel. For example, your build runner knows that a staging deploy failed. It sends a JSON message to the webhook URL, and Slack posts it to the channel you picked at setup. A standard success response is HTTP 200 with plain-text `ok`. Check the actual channel as well, because a valid URL for the wrong channel can still succeed. [Slack's incoming webhook guide](https://docs.slack.dev/messaging/sending-messages-using-incoming-webhooks/)

## Set up the webhook in a test channel

Pick a Slack workspace where you can install the app and a test channel whose members expect the alert. Name the app for the source, such as **Build Alerts**, and choose a destination such as `#build-alerts-test`. If you want to alert a private channel, the person authorizing the webhook needs to be a member. Get that access or use a channel you already belong to before trying to authorize the webhook. [Slack setup and private channel requirements](https://docs.slack.dev/messaging/sending-messages-using-incoming-webhooks/)

1. Open [Slack app settings](https://api.slack.com/apps) and open the app you intend to use. For a new app, select **Create New App**, choose **Pick features**, then enter its name and select your test workspace.
2. Select **Incoming Webhooks** and enable **Activate Incoming Webhooks**. Turning on the feature makes webhook creation available for the app. It does not create an endpoint for your chosen channel yet.
3. Select **Add New Webhook to Workspace**, review the workspace and channel in the authorization screen, and authorize the app. Back in the app settings, find the row for the channel you selected and copy that row's URL.
4. Save the URL in the sender's secret store. Give the entry a name that identifies the environment and destination, such as `SLACK_BUILD_ALERTS_TEST_WEBHOOK_URL`. Record the app, workspace, channel, and owner separately, without the URL. [Slack's webhook creation steps and secret guidance](https://docs.slack.dev/messaging/sending-messages-using-incoming-webhooks/)

![Diagram showing how the Slack app authorizes a test channel, stores the webhook URL in the sender's secret store, and posts an alert only to its bound channel.](img/slack-incoming-webhook/channel-binding.svg)

Set up production separately after the test channel passes. An app can have more than 1 webhook. Use a distinct URL and secret entry for each fixed destination so that a configuration change doesn't silently send test builds to the production channel. You cannot override the bound channel or the app's display name and icon in the message payload. [Slack's webhook setup and formatting behavior](https://docs.slack.dev/messaging/sending-messages-using-incoming-webhooks/)

## Send a synthetic build failure and verify the result

This example uses a fake staging failure for a project called `checkout-api`. Nothing here was sent to Slack. The event is `DEMO-42`, the reported failure is a smoke test, and the link points to a placeholder domain. The notification should tell an on-call engineer what broke and where to investigate, without copying build logs into the channel.

Save the payload as `slack-test.json`. The top-level `text` is a short human-readable summary. The block underneath adds a next step and a link, using Slack's `mrkdwn` link syntax. For the very first setup check you can remove `blocks` and send only `text`, then add the richer layout once routing is proven. [Slack webhook formatting examples](https://docs.slack.dev/messaging/sending-messages-using-incoming-webhooks/)

```json
{
  "text": "DEMO-42: checkout-api staging deploy failed its smoke test.",
  "blocks": [
    {
      "type": "section",
      "text": {
        "type": "mrkdwn",
        "text": "*Staging deploy failed* · checkout-api\nEvent: DEMO-42\nCheck the smoke test in <https://example.com/builds/42|build 42>."
      }
    }
  ]
}
```

If you're running this in your own test workspace, inject the test URL via your secret manager. The command deliberately has no default destination. It exits if the secret was not set, doesn't enable automatic retries, and prints the HTTP status alongside the response. Don't run it with shell tracing or verbose request logging enabled.

```sh
: "${SLACK_BUILD_ALERTS_TEST_WEBHOOK_URL:?Set the test webhook secret first}"

curl --silent --show-error --fail-with-body --max-time 10 \
  --header 'Content-Type: application/json' \
  --data-binary @slack-test.json \
  --write-out '\nHTTP %{http_code}\n' \
  "$SLACK_BUILD_ALERTS_TEST_WEBHOOK_URL"
```

For this fixture, look for 3 things before testing a real event.

1. The response is `ok` and HTTP 200. This is the expected Slack success response, not a JSON object with fields you need to parse. [Slack's response contract](https://docs.slack.dev/messaging/sending-messages-using-incoming-webhooks/)
2. Exactly 1 post marked `DEMO-42` appears in the test channel under the expected app name. Confirm that the block is readable and the link label makes sense. The synthetic link is a placeholder, so the first real staging test should also verify that recipients can open the real build link.
3. The sender records the event ID, a nonsecret destination label, the time, the attempt number, and the outcome. It doesn't record the webhook URL or blindly store the whole request. For example, log `event=DEMO-42 destination=staging-builds outcome=delivered status=200 attempt=1`.

If this works from your laptop but not from the job runner, test the runner separately. Check whether the job can read the correct secret, whether network policy allows it to reach Slack, and whether it is running the same payload version. A successful local request demonstrates that the endpoint and fixture worked from your laptop. It doesn't prove that a deployed job can use them.

## Make the sender reliable before it sees production traffic

Decide which events warrant a post before wiring the notifier into a busy pipeline. In this example, send a message on a failed completed build, not at every step and retry. Include the service, environment, outcome, and run link. If the first response should be to pause a promotion or check a specific dashboard, put that action in the alert. Keep raw logs, customer identifiers, and credentials out of the message itself.

Put outbound work in a queue when events can arrive faster than people can act on them. Slack documents a general posting rate of 1 message per second per channel and may allow short bursts. Don't rely on bursts to flush a backlog. If the endpoint returns HTTP 429, read `Retry-After` and hold delivery to that destination for at least that many seconds. If 30 related build jobs fail together, consider sending 1 incident summary with links to the affected runs instead of posting 30 nearly identical messages. [Slack message posting and HTTP rate limits](https://docs.slack.dev/apis/web-api/rate-limits/)

Track delivery by an event ID and a destination label. Claim that pair atomically before sending so 2 workers can't both accept the same event at once. Keep the delivery record long enough to cover the source's replay window. Slack doesn't document an idempotency key for incoming webhook requests, so this reduces duplicate sends you control but can't prove exactly-once delivery. If the client times out after sending, the message may already be visible. Check the channel for the event marker before another attempt. [Slack's incoming webhook request and response format](https://docs.slack.dev/messaging/sending-messages-using-incoming-webhooks/)

To test deduplication, feed `DEMO-42` into your staging producer twice, more than 1 second apart. Look for 2 producer receipts, 1 outgoing attempt, and 1 post. Then pass `DEMO-43` through the same path and verify that it is delivered independently. Checking only the channel can hide a bug where the second attempt was sent but rejected. These are expected results for a proposed test, not results from a live Slack run.

## Troubleshoot a Slack incoming webhook that isn't posting

Start with the exact HTTP status and short response body, then decide whether retrying can help. Do not roll out retries for every non-200 response. A malformed message, a disabled endpoint, and an overload call for different fixes. [Slack webhook error guide](https://docs.slack.dev/messaging/sending-messages-using-incoming-webhooks/) · [Slack HTTP 429 guidance](https://docs.slack.dev/apis/web-api/rate-limits/)

![Flowchart sorting webhook results into successful delivery, rate-limit delay, request or destination repair, and uncertain delivery that needs checking before replay.](img/slack-incoming-webhook/delivery-triage.svg)

| What the sender sees                                               | What to check first                                                                                                                                                                                                                                                                                                                                      |
| ------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| HTTP 200 and `ok`, but no post where expected                      | Verify the workspace and look up the channel bound to the exact secret entry the runner loaded. Search for the unique event marker. Don't change the payload's channel field to try to reroute it. [Slack destination behavior](https://docs.slack.dev/messaging/sending-messages-using-incoming-webhooks/)                                              |
| `invalid_payload` or `no_text`                                     | Send a known-good minimal JSON body with `text` and `Content-Type: application/json`. If it works, restore fields one at a time. Use your language's JSON serializer instead of interpolating build names or newlines into a hand-built JSON string. [Slack response bodies](https://docs.slack.dev/messaging/sending-messages-using-incoming-webhooks/) |
| `no_service`, `no_active_hooks`, or `invalid_token`                | Compare the secret version in the runner with the intended webhook in Slack app settings. Check if the webhook was disabled or removed, or if the stored URL was truncated. Repair the configuration before replaying. [Slack webhook errors](https://docs.slack.dev/messaging/sending-messages-using-incoming-webhooks/)                                |
| `channel_is_archived`, `channel_not_found`, or `action_prohibited` | Check whether the channel is still usable and whether a workspace restriction blocks the post. If you have to move the alert, authorize a URL for the new channel and update the producer's secret. [Slack destination and policy errors](https://docs.slack.dev/messaging/sending-messages-using-incoming-webhooks/)                                    |
| HTTP 429                                                           | Honor `Retry-After` and slow down the queue. Check whether multiple producers feed the same destination even when each looks quiet on its own. [Slack rate limits](https://docs.slack.dev/apis/web-api/rate-limits/)                                                                                                                                     |
| Timeout or ambiguous server failure                                | Mark it uncertain. Check for the event marker and retry only under a bounded policy that accounts for possible duplicates. Never make an open-ended retry loop the only place a failed alert is tracked.                                                                                                                                                 |

If a URL leaked into a log or a ticket, revoke the affected webhook, generate a replacement, and update the secret in the runner. Verify the replacement with a harmless marker and remove copies of the old URL where you control them. For routine rotation without a known exposure, you can verify the replacement before retiring the old webhook to reduce the chance of a delivery gap. Slack says it actively looks for exposed webhook credentials and revokes them. Don't assume that deleting the public copy is enough. [Slack's webhook secret guidance](https://docs.slack.dev/messaging/sending-messages-using-incoming-webhooks/)

## When to choose something other than an incoming webhook

| What you need                                                      | Best fit                         | What changes                                                                                                                                                                                                                                                                                                                                                                                           |
| ------------------------------------------------------------------ | -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Report a known event to a fixed destination                        | Incoming webhook                 | Keep the webhook URL secret. It posts to its authorized destination, and the success body doesn't give you a message timestamp. [Slack webhook guide](https://docs.slack.dev/messaging/sending-messages-using-incoming-webhooks/)                                                                                                                                                                      |
| Pick a channel at runtime, or store a message ID for later updates | Slack Web API                    | Use `chat.postMessage` with a token with the right scope and access to the destination. Save the returned channel and `ts` if you need to edit or delete eligible messages authored by the app. [Post](https://docs.slack.dev/reference/methods/chat.postMessage/) · [Update](https://docs.slack.dev/reference/methods/chat.update/) · [Delete](https://docs.slack.dev/reference/methods/chat.delete/) |
| Have an external event start a sequence of steps owned in Slack    | Workflow Builder webhook trigger | The URL starts the configured workflow. Its variables are inputs to the workflow, not an incoming webhook message payload. Add a message step if posting is part of the job. [Slack workflow trigger guide](https://docs.slack.dev/tools/slack-github-action/sending-data-webhook-slack-workflow/)                                                                                                     |

An incoming webhook doesn't listen for replies from channel members. If your use case is “someone mentions the app and it answers in the thread,” that's an event-driven Slack app. Carl is an example with a public setup guide for Slack events and threaded replies. Its current license permits internal self-hosting and restricts competing commercial use. Each version becomes available under the Apache 2.0 open source license 2 years after release. You can keep a build webhook and a conversational app separate, so changing the conversation setup doesn't change the build alert destination. [Carl's license](https://github.com/hirecarl/carl/blob/main/LICENSE) · [Carl's Slack setup guide](https://github.com/hirecarl/carl/blob/main/apps/agent/README.md#3-connect-slack)

## Before you turn it on

- [ ] The event warrants a message, the destination is fixed, and someone owns the route when it fails.
- [ ] Test and production use different secret entries. The owner knows where to check their bound channels and rotate them.
- [ ] A test response passed the HTTP check and the event appeared once in the intended channel under the expected app.
- [ ] The production payload gives a recipient enough detail to act but keeps sensitive data in the source system.
- [ ] The sender has a policy for duplicates, HTTP 429, missing or broken configuration, and uncertain delivery.
- [ ] Failed or dead-lettered notifications are observable outside the Slack webhook that may be down.

To start a sequence of steps rather than just send a message, use the [Slack Workflow webhook guide](/guides/slack-workflow-webhook). For an app that answers mentions, review [Slack bot tokens](/guides/slack-bot-token) and start at the incoming event in the [Slack bot diagnostic](/guides/slack-bot-not-responding).

If Stripe is your only source, first test the [native Stripe Slack integration](/guides/stripe-slack-integration) so you can compare it with maintaining a webhook.

## FAQ

### Can I send to a different or private Slack channel from the same webhook?

You can't change destinations in the request. Create another webhook and authorize the other channel. A private destination works when the installer is already a member of that channel. If the sender needs to choose from many destinations at runtime, use the Web API with the appropriate channel access instead of treating webhook URLs as channel names. [Slack webhook routing](https://docs.slack.dev/messaging/sending-messages-using-incoming-webhooks/) · [Slack Web API channel access](https://docs.slack.dev/reference/methods/chat.postMessage/)

### Can an incoming webhook reply to a thread or delete an old post?

It can reply if you supply the parent message's `ts` as `thread_ts` and the thread is in the webhook's channel. It doesn't return the `ts` of the message it posts, and the webhook itself cannot delete a message. If your sender needs to reliably keep track of the parent message it creates, post through `chat.postMessage` and store the returned timestamp. [Slack's webhook thread instructions](https://docs.slack.dev/messaging/sending-messages-using-incoming-webhooks/) · [Slack's Web API response](https://docs.slack.dev/reference/methods/chat.postMessage/)

### Why do I get HTTP 404 rather than a message?

Read the body before diagnosing the status. If it says `no_service`, start with the endpoint's configuration and look for the matching channel entry in the app settings. If it says `channel_not_found`, verify the destination rather than editing the message layout. A test to a different, approved channel with its own URL can isolate a broken route from a general problem with the sender. [Slack's webhook error descriptions](https://docs.slack.dev/messaging/sending-messages-using-incoming-webhooks/)

### Does the URL require a separate Slack bot token?

No. For a manually created incoming webhook, Slack's posting example sends JSON directly to the URL. The URL itself is the credential, so store it like a password. A bot token is a separate credential, used when calling Web API methods such as `chat.postMessage`. [Slack webhook request](https://docs.slack.dev/messaging/sending-messages-using-incoming-webhooks/) · [Slack Web API authentication](https://docs.slack.dev/reference/methods/chat.postMessage/)
