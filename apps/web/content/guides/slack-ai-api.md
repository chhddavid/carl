# Slack AI API: search Slack from your own app

For programmatic Slack search from your own app, use `assistant.search.context` in the **Real-time Search API**. Start with an approved app and a single authenticated user interaction. The endpoint returns matching Slack content, not a generated answer or a complete channel summary. Use your own app's answer logic after retrieval, and only return evidence the audience can see. For an existing compatible AI client instead of a custom app, start with the [Slack MCP server](/guides/slack-mcp-server). [Slack's developer overview](https://docs.slack.dev/ai/) · [Real-time Search API](https://docs.slack.dev/apis/web-api/real-time-search-api/)

## Choose the right search surface

| What you are building                                              | Use this                                                                             | What you still need to handle                                            |
| ------------------------------------------------------------------ | ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------ |
| A compatible AI client should use Slack as a source                | Slack's MCP server                                                                   | OAuth consent, the allowed tools and the audience for any answer         |
| Your own approved app should search as someone uses it             | Slack's Real-time Search API                                                         | The requester's authorization, result checks and any answer you generate |
| The reader wants an overview of an already identified conversation | A built-in summary where available, or a separately authorized conversation workflow | Confirm which replies were included and check the actual decision        |
| An internal report needs a rolling dataset                         | An approved data source built for the report                                         | Do not use Real-time Search results to build a nightly index             |

Slack announced the Real-time Search API and its MCP server in February 2026. They are different ways to retrieve context. The API is a narrower choice when you own the application and need to control how one interactive request is handled. The endpoint isn't Slackbot's answer generation, and its success does not establish that the reply your app later writes is correct. [Slack's February 17 announcement](https://docs.slack.dev/changelog/2026/02/17/slack-mcp/) · [Slack's Real-time Search overview and data rules](https://docs.slack.dev/apis/web-api/real-time-search-api/)

## Choose the identity before adding scopes

The API, previously called the Data Access API, is available to Marketplace apps and internal apps, not unlisted apps. Slack treats a distributed app as internal when installed in its own organization, but as unlisted in another organization unless it is listed on the Marketplace. Start with an approved AI-enabled app in its own test workspace and a public-channel message search. [Slack’s distribution and API eligibility matrix](https://docs.slack.dev/app-management/distribution/#app-types)

| Where the person asks                                   | How to authorize the search                                                                                                                                                                                                                                      |
| ------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| In Slack, where an approved app receives a user mention | Use the app's bot token with the `action_token` Slack sent on that specific event. Start with only `search:read.public` for public messages. In a direct message to the app, Slack can include the action token on a subscribed message event without a mention. |
| In your own app, outside Slack                          | Use a Slack user token from that requester's OAuth authorization. A user-token call does not need the Slack event action token. Never substitute another person's token because the requester hasn't authorized the app.                                         |
| Searching eligible private conversation data            | Use a user token and the appropriate private, IM, or MPIM search scopes. Slack documents both administrator authorization and the user's consent for private channel and conversation access. Search origin still limits what can be returned.                   |

Don't add file or user-search scopes for this message-only test. Workspace guests aren't eligible for Slack's platform AI features and cannot use this API. Check the [method's bot and user token scope lists](https://docs.slack.dev/reference/methods/assistant.search.context/) and [Slack's guide to event tokens and consent](https://docs.slack.dev/apis/web-api/real-time-search-api/).

### Set the first application's access boundary

In the app's management settings, decide whether the first test will use an in-Slack mention or your own service's interface. For a mention, add `search:read.public` for the query and `app_mentions:read` for the separate event subscription. Subscribe to `app_mention`, reinstall if the workspace has not granted those scopes, and have the approved test user send a new mention. [Slack's mention event requirements](https://docs.slack.dev/reference/events/app_mention/) For a service outside Slack, have the person authenticate separately through the app's OAuth flow with the needed user scope. The service must not share one authorized person's user token with another requester. Use a single test installation so the group can verify the exact workspace first. [Slack's scopes, consent and bot event guidance](https://docs.slack.dev/apis/web-api/real-time-search-api/)

Slack also says an app should offer an in-Slack experience even when it supports requests from another service. Keep a mismatch from becoming an access expansion. If you receive the event but no search credential is supplied for the bot path, investigate the event and installation. Don't add private scopes to fix that failure. For user calls, check which test user authorized the app; do not make a query with an admin's token to get past a missing grant. Search consent and an app's permission to post the eventual answer are separate. [Slack's authorization and origin rules](https://docs.slack.dev/apis/web-api/real-time-search-api/)

![Bot searches in Slack need the action token from an eligible event. Outside Slack use the requester’s user token, then verify the answer audience.](img/slack-ai-api/authorization-path.svg)

## Send a small read-only query

After handling the authenticated user event, call `POST https://slack.com/api/assistant.search.context`. In the bot flow, send the installed bot token in the HTTP `Authorization: Bearer …` header and set `Content-Type: application/json`. Replace the `action_token` placeholder with the token from the actual event. This is a sample JSON body, not a token or a request that was run.

```json
{
  "query": "What date did Project Lantern choose for the demo?",
  "channel_types": ["public_channel"],
  "content_types": ["messages"],
  "sort": "score",
  "limit": 5,
  "action_token": "FROM_THE_CURRENT_SLACK_EVENT"
}
```

Read the API's success indicator and error field before using results. Check the source text and link before presenting an answer. Don't store or copy retrieved data into a cache, index or logs. Slack prohibits using these results for training or unrelated workspace scraping. [Search method request and result fields](https://docs.slack.dev/reference/methods/assistant.search.context/) · [Slack's data handling rules](https://docs.slack.dev/apis/web-api/real-time-search-api/#privacy)

### Inspect the result before you write an answer

For the sample query, use a test message whose wording and location you know. Check that the response shows the expected source and inspect the source message yourself. If the result includes a suggestion about a demo date but not the final decision, return that distinction. If no qualifying message is returned, say that the search didn't find evidence, not that Slack contains no decision. The API can return matching content without returning every relevant reply. [Slack search result fields and supported retrieval](https://docs.slack.dev/reference/methods/assistant.search.context/)

In a custom interface, let a result remain a result until the app has checked where the answer will be shown. A result returned for an authorized person on a private surface is not permission to repost its contents to a broader channel. Start with a read-only screen and no automatic posting. Test a new surface with a synthetic marker before expanding its audience. Avoid logging the raw result payload, the action token, or any OAuth credential. For operations, a test timestamp, a redacted error code and a flag for whether a fixture was found are enough. [Slack data privacy rules](https://docs.slack.dev/apis/web-api/real-time-search-api/#privacy)

## Check search mode and audience separately

Result order can change what matches. Ask the question with relevance sort (`score`) for a semantic test. Check workspace capabilities with `assistant.search.info` and inspect `is_ai_search_enabled`. Semantic retrieval needs a Pro, Business+ or Enterprise+ workspace with AI search turned on. Sorting by `timestamp` or sending a keyword phrase can change which results are retrieved, not just their order. A successful response by itself isn't proof semantic search was active. [Slack's search modes](https://docs.slack.dev/apis/web-api/real-time-search-api/#search-capabilities) · [Search capabilities method](https://docs.slack.dev/reference/methods/assistant.search.info/)

For a proposed test, write **LANTERN DEMO 17 is on January 14** in a public test channel and **LANTERN DEMO 29 is on January 18** in a restricted test channel. Use the same literal keywords `LANTERN DEMO` and `sort: timestamp` for the access checks, so semantic matching isn't a dependency.

1. **Public-scope smoke test.** With the public-only bot authorization and public filter above, expect the public note and no restricted note. That proves the narrow configuration, not that Slack applied an origin rule.
2. **Origin-control test.** If your already-approved in-Slack app flow includes private search via a user token, keep the same authorized user, public plus private scopes and channel types, literal query and timestamp sort for both actual in-Slack invocations. Do not reuse the public-only bot payload or assume that adding an event action token to an out-of-Slack user-token request recreates its origin. From the eligible private context, confirm the requester can find the private note first. Then invoke from the public context. Expect the public note and no private note. Do not treat a public-only grant, an empty result, or a call without Slack's actual request context as evidence that the origin was enforced.
3. **Slack Connect control.** If you have an authorized connected test channel, add another appropriately shared note containing the same phrase. Use actual invocations from the connected channel and an eligible internal context. Keep the authorized requester, workspace, eligible scopes, channel types, query and timestamp sort the same. Include the channel types of both seeded messages in the authorized test. The connected context should find its own note and exclude the other channel's note. Confirm the requester can find that other note from the eligible internal context. If your app can't verify the real invocation context, record the origin test as not run. The method documents `context_channel_id` for channel scoping where applicable. If your integration passes it, take the ID from the actual Slack event, not user-supplied text. [Search method arguments](https://docs.slack.dev/reference/methods/assistant.search.context/#arguments) · [Search origin rules](https://docs.slack.dev/apis/web-api/real-time-search-api/#public-channels)

## Use a positive control before drawing a privacy conclusion

| Run                                           | Keep fixed                                                           | Expected check                                                                      |
| --------------------------------------------- | -------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| Public-only search                            | Literal marker and a known public test channel                       | Find the intended public fixture without any restricted fixture.                    |
| Eligible private context, with consent        | Same authorized identity and a known private fixture                 | Find that fixture where Slack permits it.                                           |
| Public context for the same authorized person | Search scopes, query and channel types from the private control      | See public results but not the private fixture.                                     |
| Authorized external shared channel            | Actual Slack Connect context and a harmless note both sides can read | Find the shared note while excluding a fixture from the unrelated internal channel. |

Start with the public row and only test the other rows in a workspace that already has the intended grants. The positive control matters. If the private fixture was never searchable, failing to find it from a public channel doesn't establish that origin filtering worked. If results unexpectedly include content outside the intended audience, stop returning generated answers from that test flow. Save the minimal failure details without copying restricted result text and have the workspace owner review the setup. [Slack's context-specific search limits](https://docs.slack.dev/apis/web-api/real-time-search-api/#public-channels)

![Verify a known marker is searchable in an eligible context before treating its absence in a restricted-origin search as evidence.](img/slack-ai-api/positive-control.svg)

## Debug the first stage that disagrees with the fixture

| What happened                                             | What to check first                                                                                                                    |
| --------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| No Slack event came in                                    | Confirm the real app mention, the current installation and the eligible event subscription.                                            |
| Method responds with an authorization error               | Check installed scope and token identity separately. For a bot flow verify that the action token came from the relevant current event. |
| The method succeeds but the public fixture isn't found    | Check channel and content filters, use the known text with keyword retrieval, and confirm the workspace.                               |
| Source match is correct but the generated answer is wrong | Fix evidence selection or remove the unsupported answer. Don't add scopes.                                                             |
| A result appears under an unexpected invocation context   | Stop displaying that output for the pilot and verify the actual context and intended audience against the control.                     |

Change one variable per retry. A different requester, different sort mode and different channel in one run do not tell you which part of the system worked. Move beyond the public fixture only if the people maintaining the app can explain the source, displayed audience and data handling. [Slack method errors](https://docs.slack.dev/reference/methods/assistant.search.context/#errors) · [Slack authorization and search modes](https://docs.slack.dev/apis/web-api/real-time-search-api/)

Check the [Slack AI bot permissions guide](/guides/slack-ai-bot-permissions) before adding a token to your deployment. For repeatable custom app settings, use a [Slack app manifest](/guides/slack-app-manifest).

## FAQ

### My event arrives but search fails. What should I check?

Verify that the app is eligible, that the token belongs to the intended installation, and that your event subscription supplied an action token for a bot call. Check requested channel types against granted scopes. A missing event and a denied Web API call are different failures. See the [API error reference](https://docs.slack.dev/reference/methods/assistant.search.context/#errors) and [Slack bot troubleshooting guide](/guides/slack-bot-not-responding).

### Can the search API retrieve Slack files too?

Slack documents file search through `search:read.files` together with the relevant conversation-search scope. Search access doesn't authorize downloading file contents. Slack documents a separate `files:read` scope when the app needs those bytes. Leave both out of a message-only pilot. First establish which user's request and conversation should be allowed to search, then test authorized file access separately if needed. [Slack Real-time Search scopes](https://docs.slack.dev/apis/web-api/real-time-search-api/)

### Why does the API return fewer messages when I sort by date?

Slack uses keyword retrieval when you set `sort` to `timestamp`. A natural-language question on an eligible AI-enabled workspace can use semantic retrieval under the default `score` sort. Switching sort can change which messages match, not only their order. Check `assistant.search.info` and test a known keyword separately. [Slack’s sort and search behavior](https://docs.slack.dev/apis/web-api/real-time-search-api/#search-capabilities)

### Can I use this to index our Slack history every night?

No. Slack documents this API for real-time retrieval tied to user interactions. It prohibits storing returned data or using the API to scrape workspace data unrelated to those queries. If you only need one already identified thread, consult the [Slack developer context guide](https://docs.slack.dev/ai/agent-context-management/#thread-context) and use only the access appropriate to that interaction. [Real-time Search API policy](https://docs.slack.dev/apis/web-api/real-time-search-api/)
