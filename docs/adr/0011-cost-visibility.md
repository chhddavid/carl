# 0011: Cost control through spend limits and usage reports, never on messages

- Status: Accepted (amended by 0038)
- Date: 2026-12-02
- Deciders: Maintainers

## Context
Unpredictable cost is the most common complaint about Viktor (11 sources). Viktor handles cost at the workspace level, never in the conversation:
- workspace credits
- spend limits per member, which need an admin approval card to set
- usage reports
- a warning when a scheduled task would run more than about 6 times a day

A cost line on replies would clutter shared threads, make Carl feel like a running meter, and mean nothing to self-hosters.

## Decision
- **No price or cost appears on any shared message.** The one exception is the private task receipt (ADR 0038): an ephemeral message only the requester sees, never posted in a thread.
- **Workspace balance or cap.** Hosted workspaces have a prepaid balance. Self-hosted workspaces have an optional monthly cap.
- **Admins.** A workspace admin is a Slack admin, owner or primary owner (never a bot or deleted user). In hosted mode, the member who installed Carl also counts. One helper in the agent (`wiring/admins.ts`) makes this decision for every feature.
- **Spend limits per member.** Admins set a monthly limit (calendar month, UTC) per person, and a workspace default. Admins set limits directly with a text command; there is no approval card. A member's limit is their own limit if set, else the workspace default, else `DEFAULT_MEMBER_LIMIT_USD` (self-host), else none. An admin can set the workspace default to "none", which differs from unset. Limits are checked in the same serialized reservation step as the balance or cap (ADR 0018): a request is allowed when spent + open reservations + request is at most the limit. When someone reaches their limit, Carl tells them privately and stops taking their tasks until the next month or until an admin raises the limit. When the workspace cap and a member limit are both hit, the workspace message wins.
- **Usage command.** Carl has no slash commands, so `usage` is a text command (mention or DM). `usage` replies privately with the member's spend this month, their limit and what remains; admins also see the workspace total, the cap or balance, and the top members. Admins run `usage limit @member <amount|none>` and `usage default-limit <amount|none>` (dollars, up to $100,000, at most 2 decimals). For a member, `none` removes their own limit so the default applies.
- **Usage report.** App Home is to show the same usage summary. A weekly report goes to admins by DM on Mondays at 15:00 UTC: the last 7 days and month to date, top members, spend by kind (model, sandbox, tool), the cap or balance, and members at or over 80% of their limit. It is skipped when there was no spend in the last 7 days, and sent at most once per ISO week.
- **Alerts.** Admins get a DM at 50%, 80% and 100%, at most once per period and threshold. When one settle crosses several thresholds, one DM names the highest.
  - Self-host with `MONTHLY_CAP_USD`: settled spend this month against the cap. A reservation refused by the cap sends the 100% alert.
  - Hosted: each top-up starts a new period. The base is the available balance plus spend settled since the latest top-up plus open reservations; used is spend settled since that top-up. A reservation refused for insufficient credits sends the 100% alert.
  - Self-host without a cap: no alerts.
  - Admin DMs may show amounts. Messages in shared threads never do.
- **Guardrails for schedules.** Carl warns when a new scheduled task would run more than 6 times a day, and test-runs new tasks with writes blocked. Every scheduled run counts against the creator's spend limit.
- **Clean stop.** At any limit, Carl stops cleanly and says which limit was hit. He never fails silently.

## Consequences
- Matches what Viktor users already understand, and fixes their main pain: limits and reports exist and are on by default.
- The metering ledger (ADR 0008) must record the member and the schedule on every row.
- Limit checks read the workspace ledger from two days before the month starts. A reservation left open since before that is stale and is ignored by limit checks.
- In hosted mode, the D1 org ledger stays the money source of truth. The WorkspaceAgent keeps a mirror of each reservation and its terminal entry (fee-inclusive amounts) for member limits and reports, so hosted limits and reports include Carl's fee.
- Per-member limits rely on Slack user IDs. Shared or bot-triggered runs are attributed to the schedule's creator.

## Alternatives considered
- A cost line on every reply: rejected (noise, meter anxiety).
- Asking before expensive tasks, with a price estimate in the thread: rejected, because it puts a price on messages.
