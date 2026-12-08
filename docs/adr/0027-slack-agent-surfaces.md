# 0027: Slack agent surfaces: viewed channel, suggested prompts and Stop

- Status: Accepted
- Date: 2026-12-05
- Deciders: Maintainers
- Amends: [0009](0009-data-storage-and-privacy.md), [0018](0018-paid-before-use.md)

## Context
Carl's Slack app is an agent app: the manifest sets `features.agent_view` and the bot has `assistant:write`. That gives Carl Slack's top-bar entry point and split view, a private chat with Carl next to whatever the member has open. Messages typed there arrive as `message.im`. Opening the chat sends `app_home_opened` with `tab: "messages"`.

Three agent features apply to Carl:
- `app_context_changed` reports what the member is viewing as `context.entities`, ordered by relevance. Once Carl subscribes, Slack also attaches that context to `message.im` (as `app_context`) and to `app_home_opened` (as `context`). An empty context is `{}`.
- `assistant.threads.setSuggestedPrompts` sets up to four prompts at the top of the Messages tab. Agent apps must omit `thread_ts`. The method is Tier 4.
- `agent_session_stopped` is sent when a member presses Stop on a session in `processing`. Slack stops Carl's streaming messages itself, but Carl must stop its own work and move the session out of `processing`.

Sources: https://docs.slack.dev/ai/developing-agents, https://docs.slack.dev/surfaces/split-view, https://docs.slack.dev/ai/agent-sessions, https://docs.slack.dev/ai/migrating-to-agent-messaging, https://docs.slack.dev/reference/events/app_context_changed, https://docs.slack.dev/reference/events/agent_session_stopped, https://docs.slack.dev/reference/methods/assistant.threads.setSuggestedPrompts. The docs example for `app_context_changed` omits the viewing member. Slack's own SDK types it as a required `user` field (https://github.com/slackapi/node-slack-sdk/blob/main/packages/types/src/events/app.ts).

## Decision
Subscribe to `app_context_changed`, `agent_session_stopped` and `agent_session_title_changed`. Use the viewed channel as untrusted context for one-to-one DMs, set suggested prompts on the Messages tab with a per-member throttle, and make every run stoppable.

**Viewed channel.**
- Ingress only records the channel. It writes one row per member to the workspace Durable Object (`viewed_channels`) after the acknowledgement and never enqueues a model job. An empty context deletes the row. Rows expire after 30 minutes and the hourly cleanup removes them.
- The first channel or message-context entity is used. Canvas, list and other entities are ignored, as are values that don't look like Slack channel IDs.
- Only a one-to-one DM (`channel_type: "im"`) uses a viewed channel. Context on the message wins, then a fresh stored row for the same member in the same workspace. Group DMs, channel mentions and follow-ups never get one, because other people can read those replies.
- Carl reads at most the last 30 messages before the DM, capped at 12 KB and keeping the newest. It reads them with the bot token of the workspace that sent the event, so it can only see channels Carl was already invited to. They reach the model labeled untrusted, after a line that names the channel ID so "summarize this channel" works. The entity's own `team_id` is not used for routing.
- If Carl can't read the channel (`not_in_channel`, `channel_not_found` or any other Slack error), it answers without the excerpt and logs a warning with the Slack error code only.
- Isolation: the store lives in the workspace's own Durable Object, which rejects any call naming another workspace. Rows are keyed by member. Tests cover expiry, per-member and cross-workspace isolation.

**Suggested prompts.** On `tab: "messages"`, Carl sets three prompts in the member's DM: catch up, summarize and draft a reply. When a viewed channel is known, the prompts name it. A per-member row (`suggested_prompts`) allows one update per 10 minutes unless the viewed channel changed. Failures log a warning with the Slack error code and never fail the event. The throttle is claimed before the call, so a failed call waits for the next window. The Home tab is unchanged.

**Stop.**
- `agent_session_stopped` is routed to the thread's `ThreadAgent` (workspace, channel, thread), which aborts its in-flight run through an `AbortSignal` passed in `TaskInput.signal`. A stop for a finished run, an unknown thread or another workspace is a no-op. Slack shows Stop to everyone in the session, so any member in the thread can stop it, as in Slack's own UI.
- Carl releases the reservation if the model call has yet to start and settles from complete stream usage if it arrives. The ledger allows one terminal row per reservation, caps the charge at the hold, and keeps the balance nonnegative.
- For OpenRouter, Carl reads `X-Generation-Id` in the model client's fetch wrapper so it can look up a request stopped before the first chunk. The raw chunk ID covers streams without the header. Carl polls the generation endpoint for up to 30 seconds and prices the reported tokens through its own table. It uses native counts when available and logs OpenRouter's `total_cost` alongside Carl's quote before the hosted fee. Some upstream providers continue generating after an abort, so their records may include the complete response. [OpenRouter streaming](https://openrouter.ai/docs/api-reference/streaming), [generation lookup](https://openrouter.ai/docs/api-reference/get-a-generation)
- If the generation record is still pending, the workspace keeps the reservation open and checks again every minute. After 24 hours it makes one final lookup and logs `billing.stop_estimated` if it has to charge the estimate. That fallback also applies when Carl has no way to look up the request. It uses estimated input plus one token per streamed byte, up to the output cap.
- For Anthropic, Carl takes input and cache usage from `message_start`. For output it uses the larger of the reported cumulative usage and the token count of the text received as an assistant turn. The count uses fixed user turns on either side of the reply and subtracts their baseline count. The endpoint is free and rate-limited. Carl uses the same fallback if counting fails or input usage is missing. [Anthropic streaming](https://platform.claude.com/docs/en/build-with-claude/streaming), [token counting](https://platform.claude.com/docs/en/build-with-claude/token-counting)
- The reply ends with what was already written plus "_Stopped._". If Slack already closed the stream, the existing reply-stream fallback posts the remainder. Status is then cleared with an empty `assistant.threads.setStatus`, which the compatibility bridge maps to `active`.
- Coding tasks use the same signal. It joins the task deadline, so the tool loop, sandbox commands and PR creation stop. The in-flight model step uses the same stop billing rules. The sandbox settles its elapsed time, and the progress message reads "Stopped.".

**Deferred.** Moving from `assistant.threads.setStatus` to `agents.sessions.setStatus` is deferred while Slack's compatibility bridge works. Titles from `agent_session_title_changed` are acknowledged and ignored, since Carl keeps no session titles.

## Consequences
- Split view becomes useful without extra commands: "what did I miss here?" works on the channel beside the chat.
- Carl stores one channel ID and two timestamps per active member. It stores no message text, so ADR 0009's "no stored Slack messages" still holds.
- Anthropic's token count is an estimate. Without a cumulative usage event, Carl can count only text it received, so text still in flight, thinking and tool-call tokens can go uncounted. Carl adds zero margin because Anthropic publishes no bound for the gap.
- Stop can't interrupt a queued message that hasn't started. Only the run in progress is aborted.
- If Slack starts omitting `user` from `app_context_changed`, viewed channels then come only from context attached to DMs. Carl drops events without a member rather than guessing one.

## Alternatives considered
- Release on every stop: free partial answers, and it doesn't match what providers charge.
- Charge the full reservation on stop: short runs can use much less than the hold.
- Use `authorizations[].user_id` as the viewer when `user` is missing: that field describes the installation, not the viewer.
- Read the viewed channel in ingress: too slow for Slack's 3-second acknowledgement, and wasted on members who never ask.
- Keep context for group DMs: it would leak one member's view to others.
