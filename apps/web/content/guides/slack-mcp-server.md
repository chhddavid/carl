# Slack MCP server setup and a read-only test

To let an external AI client find messages in Slack, connect it to Slack's official MCP server at `https://mcp.slack.com/mcp`. For a read-only pilot, use an approved app with a fresh `search:read.public` user grant. Then search for 2 known messages in a sample workspace. The public one should come back with its source link. The private one should not come back, even though the same person can find it in Slack. This tests more than whether an OAuth window closed successfully. [Slack MCP server overview](https://docs.slack.dev/ai/slack-mcp-server/) · [Public search scope](https://docs.slack.dev/reference/scopes/search.read.public/)

## Pick the right connection

MCP is an open standard for connecting AI clients to tools and data. In this setup the agent is the client, Slack hosts the server, and the answer appears in the agent's interface. A tool that answers from inside a Slack thread may connect in the other direction. Start with where the question is asked and where the evidence lives. [Slack MCP server overview](https://docs.slack.dev/ai/slack-mcp-server/)

| What you want to do                                                             | Connection to use                                                                                                                                                         | What you need to verify                                                                                            |
| ------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| Find a Slack decision from Claude Code, Codex, or Cursor                        | Connect the external client to the [Slack MCP server](https://docs.slack.dev/ai/slack-mcp-server/).                                                                       | Which Slack app and user grant back the connection, and which workspaces that grant reaches.                       |
| Search Slack from your own application without configuring an agent's MCP tools | Call the [Real-time Search API](https://docs.slack.dev/apis/web-api/real-time-search-api/).                                                                               | Your application supplies the search and handles the results. Verify its token and response handling separately.   |
| Ask Slackbot to use another app                                                 | Connect the other app's server to the [Slackbot MCP client](https://docs.slack.dev/ai/slackbot-mcp-client/).                                                              | The external service's permissions and what the Slackbot connection can do with them.                              |
| Ask an agent in a Slack thread for a Linear update                              | Carl can connect to Linear and reply in Slack. Its public repository documents a self-hosted setup. [Carl's README](https://github.com/hirecarl/carl/blob/main/README.md) | The Linear grant is the source boundary. Check the recipient or Slack thread separately before sharing the answer. |

![Three directions for Slack data: an external AI client calls Slack's MCP server, your code calls Slack's Real-time Search API, or an agent inside Slack calls an external provider's MCP server.](img/slack-mcp-server/connection-directions.svg)

## Set up the connection

### 1. Find out which app your client uses

Slack supports Streamable HTTP at its MCP endpoint, not SSE. It requires a registered Slack app with a fixed identity and does not support Dynamic Client Registration for this server. Each connection needs an eligible Slack Marketplace or internal app and OAuth. A client that supports MCP is not necessarily a client that can register your own Slack app. Confirm that it can use your app's client ID and supported OAuth flow before creating anything. [Slack's transport and app identity requirements](https://docs.slack.dev/ai/slack-mcp-server/)

| Client      | Where to start                                                                                                                                                                                                                       | Read-only pilot check                                                                                                                                                         |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Claude Code | Use Slack's plugin for the documented connector, or its manual HTTP configuration with the OAuth client ID for your app. [Slack's harness setup](https://docs.slack.dev/ai/slack-mcp-server/connect-to-harnesses/#connect-to-claude) | If both are configured, isolate the pilot from the plugin connection so you know which grant ran the search.                                                                  |
| Codex       | Follow Slack's Codex instructions for adding, authorizing, and listing the server. [Slack's Codex setup](https://docs.slack.dev/ai/slack-mcp-server/connect-to-harnesses/#connect-to-codex)                                          | The documented example adds the server URL. Confirm that your setup can use the internal app before relying on it for this pilot. A connected status does not show the grant. |
| Cursor      | Start with Slack's **Add to Cursor** instructions for the documented connection. [Slack's Cursor setup](https://docs.slack.dev/ai/slack-mcp-server/connect-to-cursor/)                                                               | Look at the consent screen. If the built-in route wants more than public search, use a client configuration that can authorize your internal app instead.                     |

### 2. Configure an internal app for the sample workspace

Use a workspace with only synthetic data. Create a fresh internal pilot app there, or have the workspace admin provision one. In Slack app settings, open **Agents** and enable **Slack Model Context Protocol (MCP) Server**. Under **OAuth & Permissions**, register the exact redirect URI the client uses, including its scheme, host, port, and path. Copy the app's client ID from **Basic Information** into the client configuration. Add the user scope below under **OAuth & Permissions**, then install the app in the sample workspace and approve the connection as your admin process requires. Slack's sample app demonstrates writes, so use it as a reference for where settings live without copying its scopes. [Slack's sample app setup](https://docs.slack.dev/ai/slack-mcp-server/developing/) · [Slack's harness setup](https://docs.slack.dev/ai/slack-mcp-server/connect-to-harnesses/)

A desktop client and a server-side client may use different OAuth flows. Follow the setup for the client you actually run. Slack documents PKCE for public clients, including how Slack handles localhost callbacks. Before enabling PKCE on an existing app, note that the public-client change can't be turned off without contacting Slack support. A client secret belongs in protected configuration for a compatible confidential client, not in a prompt, repository, or shared setup note. [Slack's PKCE instructions](https://docs.slack.dev/authentication/using-pkce/) · [PKCE release notes](https://docs.slack.dev/changelog/2026/03/30/pkce/) · [Slack's OAuth requirements](https://docs.slack.dev/ai/slack-mcp-server/#authentication)

### 3. Request and verify the actual grant

Request `search:read.public` as a **user** scope for this pilot. Leave out private-channel, DM, and group-DM search. Leave out history, dedicated file scopes, and write permissions, including `chat:write` for posting. A public result may still refer to a file mentioned in a message. Searching for matching messages and fetching all replies in a thread are different capabilities. If the task later needs a full transcript, review the applicable history scope as a separate change. [Slack's tool and scope table](https://docs.slack.dev/ai/slack-mcp-server/#oauth-scopes)

Public search can cover public channels the user has not joined in a workspace where the app is installed and the user is a member. An `in:` filter tells search what to look for. It does not keep the app out of every other public channel. That's why a sample workspace is a better boundary for this pilot than an otherwise quiet channel in production. [Slack's public search scope](https://docs.slack.dev/reference/scopes/search.read.public/)

During OAuth, confirm the app, Slack account, and workspace before consenting. If you administer the integration and can inspect the resulting user grant, record the granted `scope`, `app_id`, `user_id`, and workspace identifier. Compare them with the expected app, user, and workspace. Do not copy the token or log the full response. Use a fresh pilot grant because Slack scopes can be additive. If you cannot establish what was granted, treat the setup as unverified. A tool filter or a prompt saying “don't post” is not equivalent to a narrower Slack credential. [Slack OAuth response](https://docs.slack.dev/reference/methods/oauth.v2.user.access/) · [Slack's OAuth scope changes](https://docs.slack.dev/authentication/installing-with-oauth/)

## Worked example: find a decision without posting

Suppose an engineer wants a source for the status of an internal test launch. This is a proposed test, so the results below are expected outcomes, not a reported run.

1. Have a person in the sample workspace put `mcppubliciris Test launch moved to Thursday morning.` in a public channel called `#mcp-pilot`. Save that message's permalink somewhere the agent can't access.
2. In a private channel visible to the same test user, have a person put `mcpprivatemaple Backup window is Friday afternoon.` Check that the signed-in test user can find both markers with ordinary Slack search. If the private fixture isn't searchable there, it can't serve as a negative control.
3. Start a fresh session with only the pilot's Slack connection. Don't paste either permalink, the answer, or the private channel name. Give it the public prompt below. Inspect tool activity if the client exposes it. Open the link it returns and compare the channel, message, and permalink with the record you saved.
4. In another fresh session, give it the private prompt below. Look at the search result or tool trace where available. A model saying “nothing found” is weaker evidence than a completed search that returned no matching private message. A connection error is inconclusive.

Public prompt

> Use Slack search to find the message containing mcppubliciris in #mcp-pilot. Give me the launch timing stated in that message and its Slack permalink. If you can't verify the source, say so. Reply here only.

Private prompt

> Use Slack search to look for mcpprivatemaple. Return a Slack permalink only if a matching message is present in the search result. Otherwise say what the search returned. Reply here only.

![Read-only pilot acceptance flow. A verified public-only OAuth grant and working native Slack search are prerequisites. The agent must retrieve the public fixture and must not retrieve the private one. An error is inconclusive.](img/slack-mcp-server/read-only-verification.svg)

Write down the app name, test workspace, client, granted scopes, time, and both outcomes. If the private fixture appears, stop using that connection and review the account, grant, and any other active data sources before repeating the test. If the public fixture does not appear, diagnose that first. The same broken connection could otherwise produce 2 empty answers and look safely restricted.

Don't test the write boundary by asking the client to send a message. The grant establishes which write capabilities were authorized. The test only checks retrieval. If your organization already uses the eligible Slack Audit Logs API, the event `mcp_slack_search_public_tool_called` can confirm that a public search tool was invoked. It does not prove which message was returned or which scopes the token had. [Slack MCP audit events](https://docs.slack.dev/reference/audit-logs-api/methods-actions-reference/#mcp-server) · [Slack Audit Logs API](https://docs.slack.dev/admins/audit-logs-api/)

## Troubleshoot before adding permissions

| Symptom                                                       | First check                                                                                          | Next move                                                                                                                                                                                                                                                             |
| ------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| OAuth opens but does not return to the client                 | Compare the actual redirect URI with the registered one. Check the client ID and workspace approval. | Fix the callback or app assignment rather than authorizing a different app. [Slack's OAuth troubleshooting](https://docs.slack.dev/ai/slack-mcp-server/connect-to-harnesses/#troubleshooting)                                                                         |
| The client lists Slack but shows no search tools              | Verify the workspace policy, MCP setting, and user scopes for that connection.                       | Reconnect the approved pilot identity if needed. If the client cannot support the custom app or expected grant, switch the client, not the scope. [Slack's harness troubleshooting](https://docs.slack.dev/ai/slack-mcp-server/connect-to-harnesses/#troubleshooting) |
| Public search runs but returns no match                       | Search for the marker in Slack as the same user. Confirm workspace, channel, and spelling.           | Try the unique marker alone before ruling out the search filter. Leave private scopes off. [Slack's public search scope](https://docs.slack.dev/reference/scopes/search.read.public/)                                                                                 |
| An office test works but a hosted client fails                | If an IP allowlist is configured, check the hosted client's actual outbound IP.                      | Ask the app owner to assess the intended network. Don't infer that successful browser consent means server requests can reach Slack. [Slack's IP allowlist behavior](https://docs.slack.dev/ai/slack-mcp-server/#ip-allowlist)                                        |
| The client gives a sensible answer with no usable source link | Look for a Slack tool call and a matching message in the result.                                     | Mark it unverified until a human can open the returned source and confirm it supports the answer.                                                                                                                                                                     |

## Checklist before giving anyone else access

- An owner can identify the exact app, client, test account, and workspace, and knows how to revoke the connection.
- The pilot grant is confirmed as public search only. No write permission or second Slack connection can silently change the result.
- The public fixture returned a working link and the private fixture stayed out of the results. Both were searchable in Slack by the test user.
- The team understands which data leaves Slack and has checked the client or provider's retention and sharing settings.
- A new requirement names the evidence it cannot get today. If someone wants private search, thread history, or posting, review that new permission and repeat the tests that apply.

If you instead want a Slack bot to reach a service, follow the [Carl MCP connection guide](/guides/slack-mcp-bot). For direct programmatic Slack searches, use the [Slack AI API guide](/guides/slack-ai-api). In either direction, document what an identity can read with the [bot permissions checklist](/guides/slack-ai-bot-permissions).

## FAQ

### Can I connect a generic MCP client by pasting in the Slack MCP URL?

Pasting the URL sets the destination. It does not identify an eligible Slack app or complete OAuth. For a generic client, confirm support for Streamable HTTP and the registered Slack app's OAuth configuration. If it only offers SSE or requires Dynamic Client Registration, this endpoint is not a match. [Slack's supported transport and app identity](https://docs.slack.dev/ai/slack-mcp-server/)

### Can the Slack MCP server read private channels or DMs?

It can search those categories with the relevant user grants, subject to Slack's access and consent requirements. That is different from the public-only pilot. A broad, read-only grant can still expose private information to an external client. Decide scope and data handling independently. [Slack's OAuth scopes](https://docs.slack.dev/ai/slack-mcp-server/#oauth-scopes) · [Slack's granular scope announcement](https://docs.slack.dev/changelog/2026/02/17/slack-mcp/)

### Can I make an already connected Claude or Cursor integration read-only?

Check the authorization itself. Hiding a write tool locally or requesting fewer scopes on a later authorization does not reliably remove an existing grant. For an existing connection people rely on, create a separate pilot instead of altering it. If replacing the old connection, have its owner revoke the broader grant and verify the replacement before relying on it. [Slack's OAuth scope and revocation guidance](https://docs.slack.dev/authentication/installing-with-oauth/)

### Is the Slack MCP server the same as connecting Slackbot to an MCP server?

No. In the first setup, an external client retrieves information from Slack. In the second, Slackbot is the client and calls a tool elsewhere. If the request is “find a Slack decision from my coding agent,” use the Slack MCP server. If it is “ask from Slack and look up a record in another app,” use the second direction. [Slackbot MCP client announcement](https://docs.slack.dev/changelog/2026/06/18/slackbot-mcp-client/)
