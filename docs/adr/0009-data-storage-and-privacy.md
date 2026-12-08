# 0009: Tenant data in the workspace Durable Object; no stored Slack messages

- Status: Partly superseded by [0029](0029-channel-knowledge-and-proactive-ideas.md)
- Date: 2026-12-02

## Context
Slack's API terms and Marketplace guidelines say:
- never train on Slack data
- keep retention to a minimum
- for agents, "zero-copy": store metadata and fetch content in real time
- delete all data within 14 business days of an uninstall

Security is the top objection on Hacker News.

## Decision
- **Never stored:** Slack message content, beyond a running task's working memory, which is deleted when the task ends. Threads are re-fetched from Slack on each turn.
- **Stored per workspace** (in `WorkspaceAgent` SQLite):
  - settings and tool policy
  - encrypted keys and tokens
  - memory facts users explicitly save (ADR 0010)
  - schedules
  - the usage ledger, holding metadata only (no prompts or outputs)
- **Stored globally** (D1): installations, the `team_id` to agent mapping, hosted billing accounts, and aggregate usage.
- **Files** produced in the sandbox go to the thread. Copies in R2 expire after 7 days.
- **Uninstall** (`app_uninstalled` or `tokens_revoked`) triggers full deletion of the workspace's agent storage, R2 prefix and D1 rows within 24 hours, and the deletion is logged.
- **Logs** never contain message text, prompts, keys or tokens. A redaction helper is enforced by a test.
- **Training:** we never train on customer data. For hosted model routes, we use providers' zero-retention or no-training settings where offered, and document them in `PRIVACY.md`.

## Consequences
- Meets Marketplace rules and gives us an honest privacy page.
- No "search all past conversations" feature. That is a deliberate trade.

## Alternatives considered
- Storing conversation history for richer memory: breaks zero-copy and enlarges the breach surface.
