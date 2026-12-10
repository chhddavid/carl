# 0029: Public channel knowledge and proactive ideas

- Status: Proposed
- Date: 2026-12-05
- Partly supersedes: [0009](0009-data-storage-and-privacy.md), [0010](0010-memory.md)

## Context

Carl needs enough public context to answer questions about the team and suggest work it can take on. Explicitly saved facts still have their existing conversation scope.

## Decision

- Hosted installers authorize collection and processing before Slack OAuth. Self-hosters authorize it when they install the app with learning enabled. Carl explains learning in App Home and the welcome DM. He never posts in a channel he joins. Reinstall to grant the new scopes.
- An admin chooses which public channels Carl joins, in the welcome DM or App Home. Carl also learns from public channels he is already in, such as those someone invited him to. He joins each chosen channel once: after someone removes him, only choosing the channel again brings him back. The choice survives a reinstall and is deleted on uninstall. With no choice, self-hosted and hosted installs learn only where Carl was invited.
- A workspace Durable Object lists public, non-archived channels, joins the chosen ones, reads recent top-level messages, and processes new messages and thread replies delivered by Slack. The backfill defaults to 30 days. Hosted backfill stays at one history call per minute and at most 15 messages per page. Self-hosters can raise both settings. A 429 pauses calls for at least the time Slack specifies in `Retry-After`.
- Raw message text stays in a workspace and organization scoped buffer. Extraction runs at 40 messages or two hours. Successful extraction deletes the batch in the same transaction that saves the results. Unprocessed messages expire after 24 hours. Carl stores short paraphrased facts, entities, digests, and Slack permalinks. Superseded facts keep their validity history. Carl keeps at most 2,000 active facts per workspace.
- Carl uses FTS5, entity aliases, and related facts to recall public knowledge. Each fact carries a source link. Members use `knowledge` in a channel to see recent facts and `forget <ID>` to withdraw a fact. Full workspace members can recall public knowledge in one-to-one DMs and in channels Slack identifies as internal. Carl leaves it out of Slack Connect replies.
- Carl suggests three tasks after the first backfill or 24 hours, whichever comes first, once there are facts to work with. The installer can also receive up to three ideas on Mondays around 09:00 UTC. Carl compares ideas with the previous eight weeks. Channel posts require at least 20 messages that week, a usefulness score of at least 0.8, and supporting facts from that same channel. Carl posts on weekdays from 09:00 up to 17:00 UTC, with one post per channel and two per workspace per week. `ideas off` and `ideas on` control each channel or DM recipient.
- Model calls use the same reservation and settlement path as interactive tasks. The installer owns background usage. Self-hosters can set `CARL_ADMIN_USER_ID`. Otherwise usage belongs to the bot and ideas DMs are skipped. Batch IDs are deterministic. Carl skips work when the balance or spend limit blocks a reservation. `KNOWLEDGE_MODEL_ID` defaults to `MODEL_ID` and requires a price-table entry.
- Uninstall or bot token revocation wipes channel knowledge, including the buffer, facts, search index, digests, delivery history, and preferences. Carl treats derived notes and permalinks as Slack API data and keeps them within the authorized workspace and organization.
- Carl does not train models on Slack data or use the Data Access or Real-Time Search APIs for learning. Hosted operators must use a model route with no training or prompt retention and disclose the provider, retention, and data residency. Notes and ideas can be wrong. Use the Slack links to check them.

## Consequences

The Slack history limit means a busy workspace can take more than a day to finish backfilling. Backfill uses `conversations.history` for top-level messages. New thread replies arrive through the Events API. The billing ledger keeps the same accounting records as for interactive work.

## Sources

- [Slack API Terms of Service](https://slack.com/terms/api)
- [Slack history rate limits](https://docs.slack.dev/changelog/2025/05/29/rate-limit-changes-for-non-marketplace-apps/)
- [Slack conversations.replies](https://docs.slack.dev/reference/methods/conversations.replies/)
