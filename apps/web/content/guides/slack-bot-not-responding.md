# Why a Slack bot doesn't respond to a mention or DM

If your Slack bot ignores a mention, first check whether the intended app received an `app_mention` event. If delivery worked, check whether the handler acknowledged it and whether the reply API accepted the post. Those 3 checks tell you whether to look at Slack configuration, app processing, or posting permissions before replacing any credentials. [Slack's mention events](https://docs.slack.dev/reference/events/app_mention/) · [Events API delivery](https://docs.slack.dev/apis/events-api/)

If this is an installed vendor app you don't maintain, confirm the app and channel first, then give its owner the workspace, channel, time and a link to the test message. Don't ask them to share tokens or secrets in Slack. The steps below are for workspace admins and app maintainers.

## Find the last step that worked

A Slack reply starts with a Slack event, but the reply itself is a separate API operation. Treat the path as 4 checkpoints. Did Slack deliver the event to the intended app? Did the receiver accept it? Did the processing job finish? Did the message appear in the intended conversation? Work from the first checkpoint you cannot prove. If you skip to rotating a token when the request never reached your handler, you add a second change without testing the first cause. [Slack event delivery](https://docs.slack.dev/apis/events-api/) · [Message posting API](https://docs.slack.dev/reference/methods/chat.postMessage/)

| Test                                           | Expected evidence                              | Why it matters                                                    |
| ---------------------------------------------- | ---------------------------------------------- | ----------------------------------------------------------------- |
| Mention the real app in a known test channel   | A fresh `app_mention` event at the receiver    | The workspace, channel, app and subscription line up              |
| Send a DM to the app if your setup supports it | A `message.im` event in the same deployment    | DM reception uses a separate event and permission                 |
| Send a second channel mention in a thread      | A successful reply under the thread's parent   | Checks destination and reply logic, not just receipt              |
| Repeat one failing case after a single change  | A new event and an explicit success or failure | Shows which change mattered instead of masking the original error |

Use harmless text and the same workspace and account for all comparable cases. Save the original event ID when you have it, a message permalink, and the time of the test. Avoid pasting the message body or credentials into a shared troubleshooting ticket. [Slack mention events](https://docs.slack.dev/reference/events/app_mention/) · [Slack DM events](https://docs.slack.dev/reference/events/message.im/) · [Slack thread replies](https://docs.slack.dev/reference/methods/chat.postMessage/#threads)

![Four distinct checkpoints for a Slack bot reply: event delivery, acknowledgment, processing, and posting under the expected parent.](img/slack-bot-not-responding/event-to-reply.svg)

## 1. Check that your request reaches the right app

- Confirm the app is installed in this workspace. Test with the specific app mention Slack resolves, not text typed to look like a handle.
- Add the app to the test channel if it isn't already there. An app mention by itself does not send an event when the bot is outside the conversation and isn't invited.
- If channel mentions work but DMs don't, check the App Home **Messages** tab setting and the separate `message.im` bot event with `im:history`. [Slack App Home](https://docs.slack.dev/surfaces/app-home/) A DM won't arrive as an `app_mention` event. [Slack app mention behavior](https://docs.slack.dev/reference/events/app_mention/) · [Slack direct message events](https://docs.slack.dev/reference/events/message.im/)

If the app is yours, verify `app_mentions:read` and the `app_mention` bot event. Reinstall after adding a scope so the workspace grant actually includes it. If you manage configuration as code, check the [manifest setup guide](/guides/slack-app-manifest) before editing the browser and the manifest separately. [Slack manifest update requirements](https://docs.slack.dev/app-manifests/configuring-apps-with-app-manifests/)

Check the running deployment as well as the app settings. Give a staging bot a display name people can distinguish from production. If both are installed, the event received by one app proves nothing about the other's configuration. For a test with an app you maintain, compare `api_app_id` and `team_id` in the received event wrapper to the expected app and workspace. A channel can look identical in two workspaces. Record the channel ID for debugging rather than just the display name. [Slack event wrapper and authorization fields](https://docs.slack.dev/apis/events-api/)

An app's home screen can open even when the path you want to test is a message event. Send a new message as the test. If the home conversation looks different after a rollout, verify the workspace's current App Home or agent messaging settings against Slack's guide before changing the event handler. Slack's newer `agent_view` uses the Messages tab instead of the separate Chat and History tabs from `assistant_view`. [Slack App Home](https://docs.slack.dev/surfaces/app-home/) · [Agent messaging change](https://docs.slack.dev/changelog/2026/06/30/agent-messages-tab/)

## 2. Separate delivery errors from processing errors

For an HTTP Events API app, confirm that **Event Subscriptions** points to your current deployment and that Slack verified the URL. The URL check is not proof that the handler processed a new event. Test again with a fresh mention and look for the matching event in the deployment logs.

| What you observe                                | What to check next                                                                                                                                                                                                                                                      |
| ----------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| No request at the endpoint                      | Wrong workspace, missing bot membership, disabled or wrong event subscription, or an endpoint pointing to an old deployment.                                                                                                                                            |
| Slack sends an event but retries                | Check `x-slack-retry-reason` before changing the handler. `http_timeout` points to the earlier attempt missing Slack's 3-second deadline. `http_error` points to a non-2xx response. Verify the signed request, acknowledge promptly and do slower work asynchronously. |
| The event is acknowledged but the bot is silent | Check the processing stage, such as a queue, credentials, or model call, then check whether the app attempted a Web API reply.                                                                                                                                          |
| The bot sends duplicate replies                 | Look for a retry of the same event. Use the event ID to avoid processing the same delivery twice.                                                                                                                                                                       |

See the [Slack Events API response and retry docs](https://docs.slack.dev/apis/events-api/#retries) and [Slack request verification](https://docs.slack.dev/authentication/verifying-requests-from-slack/). Don't disable signature verification just to clear a failing test.

For a Socket Mode app instead of an HTTP event URL, check that Socket Mode is enabled, your handler has an active WebSocket using an app-level token with `connections:write`, and the handler acknowledges the received envelope. The bot token used for the reply is a separate credential. [Slack Socket Mode](https://docs.slack.dev/apis/events-api/using-socket-mode/) · [Slack’s connection scope](https://docs.slack.dev/reference/scopes/connections.write/)

### Trace a single event through the worker

If you own the deployment, use one correlation value across the receiver and its processing job. For example, record the Slack event ID with the received time, then log the same ID when the receiver acknowledges it, when the job starts, and when posting succeeds or fails. Log only the identifiers and error code your team needs. A record saying “enqueued” is different from “worker started.” If neither exists after a confirmed acknowledgment, investigate the handoff to your queue before changing Slack settings. [Slack's guidance on queuing event work](https://docs.slack.dev/apis/events-api/)

For an HTTP handler, the baseline is to verify the Slack signature before treating the incoming event as legitimate, answer in the allotted time, and do slow work separately. If two deliveries share the same event ID, avoid performing the reply twice. Store enough status to distinguish a completed job from one that crashed before posting. A retry should not silently drop a reply that never happened or post a second copy of one that did. Test those outcomes in a local or staging fixture, not a busy workspace channel. [Slack request verification](https://docs.slack.dev/authentication/verifying-requests-from-slack/) · [Slack event retries](https://docs.slack.dev/apis/events-api/#retries)

For Socket Mode, record the connection state before changing subscriptions. A process can be running while the socket has disconnected. Check that the reconnect path works and that you acknowledge the correct envelope, then use a fresh message to see that delivery returns. An envelope acknowledgment is not the final reply either. [Slack's Socket Mode connection and acknowledgment guidance](https://docs.slack.dev/apis/events-api/using-socket-mode/)

## 3. Check what Slack said about the reply

If the app called `chat.postMessage`, check the API response for `ok` and an error, not just the HTTP status. For `not_in_channel`, use the intended channel membership rather than widening posting permissions. For `missing_scope`, check the specific scope against the installed bot grant. If the message posts to the channel instead of replying, check that the request uses the parent message's `thread_ts`. [Slack message-posting API and errors](https://docs.slack.dev/reference/methods/chat.postMessage/)

For a self-hosted Carl deployment, verify the Worker logs, queue bindings and model configuration once Slack delivery is confirmed. Use a short prompt in a clean test channel before testing any connected tool. The [self-hosted Slack AI bot guide](/guides/self-hosted-slack-ai-bot) explains which manifest and Worker settings belong together. [Carl's agent setup docs](https://github.com/hirecarl/carl/blob/main/apps/agent/README.md)

### Separate reply failures from quiet processing

| Reply record                                          | Check to run                                                                                                                                          |
| ----------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| No reply API call is logged                           | Look for a failed or skipped job and record the reason. A handler can acknowledge a mention before it fails to fetch the context it needs.            |
| Slack returns `invalid_auth` or `token_revoked`       | Check the credential reference consumed by this process and whether the app was removed or its token replaced. Keep the token out of logs.            |
| Slack returns `channel_not_found` or `not_in_channel` | Confirm the conversation ID, the workspace for the app grant, and the app's access there. Test in the intended channel instead of broadening the app. |
| Slack returns `missing_scope`                         | Compare the specific API operation with the scopes authorized for the installed bot. Reinstall where needed, then repeat the same test.               |
| Slack accepts the post, but the thread is empty       | Check the response's `channel` and `ts`, then compare the request's `thread_ts` to the actual parent message timestamp.                               |

The right repair depends on the reply method, credentials and destination that the running service actually used. [Slack chat.postMessage behavior and errors](https://docs.slack.dev/reference/methods/chat.postMessage/) · [Slack installation updates](https://docs.slack.dev/app-manifests/configuring-apps-with-app-manifests/)

![If no reply call was made, inspect job processing. If the API rejected the call, read its error. If it accepted the call, check where the reply landed.](img/slack-bot-not-responding/silent-vs-misrouted.svg)

## Run one controlled check and stop at the first missing step

In an authorized test channel, open a thread under a harmless parent message. Send a fresh mention inside the thread with a marker such as `BOT-CHECK-104`. Record the time. Verify 1 corresponding event ID at the receiver and the acknowledgment. For HTTP events check the 2xx response. For Socket Mode, check that the handler acknowledged the matching `envelope_id`. Open the test thread and confirm exactly 1 reply from the intended bot, then compare the reply API's `channel` and `ts` with that message. An acknowledgment doesn't prove the job was queued or posted, and API success alone doesn't prove the bot replied to the right thread. Repeat with a DM only if that's the path that fails. If Slack reports `not_in_channel`, verify the reply's workspace, token identity and channel membership instead of adding broader scopes. The marker is a proposed test, not a result. [Slack's Events API](https://docs.slack.dev/apis/events-api/) · [Reply response fields](https://docs.slack.dev/reference/methods/chat.postMessage/)

## Worked diagnosis: the test channel received a post, not a reply

Suppose an operator sees 1 acknowledgment and 1 successful reply API call for `BOT-CHECK-104`, but the thread stays empty. The only visible answer is a new top-level post. Don't reinstall the app or retry the model request. The API result already confirms the bot could post. Compare the parent timestamp of the test conversation with the outgoing `thread_ts`. If that field was absent, correct the routing step and retry with a new marker in the same thread. Open the thread and check that the new response is underneath the parent, not a separate channel message. [Slack reply parameters](https://docs.slack.dev/reference/methods/chat.postMessage/)

A second plausible result is that Slack reports `missing_scope` and nothing appears anywhere. That is a different repair, even though the reporter initially says the same thing: “the bot didn't answer.” Compare the installed bot token and required scope. If you need a change, describe the one API operation it allows and run the same synthetic mention afterward. [Slack posting errors](https://docs.slack.dev/reference/methods/chat.postMessage/) · [Slack app manifest changes](https://docs.slack.dev/app-manifests/configuring-apps-with-app-manifests/)

## Close the check with something another maintainer can repeat

Record the event path that failed and the last known successful checkpoint. Include the app and workspace identifiers, a test timestamp, the first redacted error, and any change you tested. Add the result from a fresh channel thread and, only if applicable, a fresh DM. If there are multiple reports, group them by the point of failure rather than by who reported them. It is common for one setup change to fix one path without restoring another.

If the request and response path look sound but you suspect the wrong app identity, verify the [Slack bot token](/guides/slack-bot-token). If a service only needs to send a one-way alert, test a separate [incoming webhook](/guides/slack-incoming-webhook).

## FAQ

### Why does the bot only fail in private channels?

The app may not be a member of that private channel, or your workspace may restrict who can add apps. Verify membership and permissions with a workspace admin rather than copying the content into a public channel for testing. [Slack mention events](https://docs.slack.dev/reference/events/app_mention/) · [Slack app permissions](https://slack.com/help/articles/115003461503-Understand-app-permissions-)

### Why does the bot reply to mentions but not direct messages?

A DM doesn't generate `app_mention`. For an app receiving bot DMs, verify the **Messages** tab interaction settings and `message.im` with the correctly installed `im:history` scope. Check for the DM event in the same deployment before changing how the handler responds. [Slack App Home](https://docs.slack.dev/surfaces/app-home/) · [Direct message events](https://docs.slack.dev/reference/events/message.im/)

### What's the quickest way to report the problem?

Include the app name, destination, test time, message link, and which stage failed. For an app you maintain, include a redacted error code or event ID if available. A report that says “event received, reply failed with `not_in_channel`” is much more useful than “the bot is down.”
