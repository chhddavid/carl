# 0037: The plan gate and the workspace's own AI key

- Status: Proposed
- Date: 2026-12-09
- Deciders: Daniel
- Amends: [0036](0036-hosted-plan.md) (the gate it left for later), [0013](0013-settings-in-app-home.md) (hosted workspaces may bring a key)

## Context
0036 exposed `planStatus` but left the agent open to workspaces with no plan. Some teams also want to pay their AI provider directly and pay Carl only for the product.

## Decision

### The plan gate
- A hosted workspace with no active plan gets no new task. Carl answers the member privately (ephemeral, never in the shared thread) with one short line and the dashboard link to start the plan. `past_due` counts as active while Stripe retries the card.
- The check runs twice: `admit` before a task starts, and again when each model or sandbox hold is reserved, so a plan that ends mid-task stops further spend. Both read the same `planStatus`.
- Credits bought as top-ups are kept when a plan ends and work again when it restarts.

### Grace for earlier installs
- `PLAN_LAUNCH_AT` (epoch milliseconds, config; unset means no grace) marks the plan launch. A workspace with no plan (never subscribed) that was installed before it keeps working on its existing credits for 30 days after `PLAN_LAUNCH_AT`, so the deploy cuts nobody off. A cancelled or unpaid plan gets no grace, and neither does a workspace installed after the launch or a reinstall (the install time resets).
- During the window Carl sends admins (the installer and Slack admins) one short DM a week with the end date and the dashboard link. It is claimed once per ISO week and sent when a task is admitted, so an idle workspace is not nagged.
- After the window the normal gate applies.

### Own key
- Admins choose in App Home between "Carl's AI (credits)" and "Your own key". The choice is one row per workspace in `workspace_ai_settings` (`own_key`, with the org it was made for), read by `HostedAccess`. Keys are saved per workspace, so the switch is too: one workspace's admins never move another workspace of the same org, and a row made for another org (after a relink) counts as credits.
- A task decides once, when it starts, whether it runs on the workspace's key; its model keys and every hold it reserves use that decision. Flipping the switch mid-task changes the next task, so Carl never waives a charge for a call made on its own keys, or charges for a call made on the workspace's key.
- Own-key mode takes an Anthropic, OpenAI or OpenRouter key, sealed with the same `McpCrypto` envelope as self-host keys. Switching to own key with no saved key is refused with a short notice; a task on own key with no key tells the member privately.
- On own key: model calls reserve and settle $0 (a zero hold), the 20% is not charged, sandbox time is free, and `invoice.paid` still renews the cycle but grants $0 instead of $39 once every workspace of the org is on its own key, so the plan is the whole fee. While any workspace is still on credits the org keeps its $39. Leftover included credits still expire on renewal. Switching mid-cycle keeps the current cycle's included credits until the cycle ends. Background tasks (knowledge, ideas) stay on Carl's AI and credits.
- Free sandbox time is capped per workspace per UTC day by `BYOK_SANDBOX_DAILY_CAP` (default 50 jobs). Hitting it tells the member privately.
- App Home explains this in plain words on the same screen: no monthly credits on own key, the plan is the whole fee, Carl adds $0 on top of the AI bill, coding server time is included, bought credits stay in the balance.

## Consequences
- Going live needs the plan Price to exist first, because the gate blocks orgs without a plan, and `MCP_TOKEN_ENCRYPTION_KEY` must be set on the hosted agent.
- Migration `0010_hosted_own_key` adds `workspace_ai_settings`.

## Alternatives considered
- Charging a smaller plan on own key: a second price and a second plan state for little gain.
- Uncapped free sandbox: server time is our only cost on own key, so it needs a ceiling.
