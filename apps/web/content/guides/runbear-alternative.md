# A Runbear alternative for Slack teams that want to self-host

Keep Runbear if you want to configure distinct Slack bots, such as a help desk bot and a reporting bot, without running the agent service. Consider Carl if you want a shared agent running in your own Cloudflare account. Self-hosting changes who maintains the app and pays the model provider. It does not by itself control who can use an external tool or see a Slack answer. We build Carl. The comparison below uses current docs and a proposed pilot, not measured results. [Runbear Slack setup](https://docs.runbear.io/channels/slack) · [Carl's documented Slack workflows](https://github.com/hirecarl/carl/blob/main/README.md)

## Start with the difference the team will notice

Ask whether people need 2 different agents or 2 ways to ask the same agent. If the help desk and reporting team need distinct instructions, tools and audiences, test 2 named bots and deliberately give them different jobs. If the same people use the same read-only sources, a single bot with two clearly written request templates may be enough. Pick the first test by the access you need, not by whether the bots can have different avatars.

Hosting is a separate choice. Name the person who will handle Slack app approval and support for each option. For a team-operated worker, also identify who responds when a credential needs rotation or a deployment fails. Compare the maintenance cost against what control you gain. If nobody can own the runtime, a managed service is worth testing even when both products can answer the same thread. [Runbear's Slack setup](https://docs.runbear.io/channels/slack) · [Carl's public repository](https://github.com/hirecarl/carl)

![List the roles and sources, test Slack and connector access through 2 accounts, and name the operator for the chosen setup.](img/runbear-alternative/named-vs-operated.svg)

## Decide who should operate and configure the agents

| If your team needs                                    | What to check                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| ----------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Different bot names for different functions           | Runbear documents a dedicated Slack bot with its own name and avatar for an agent, as well as a shared Runbear bot. Create a connection for the channel or DM the agent should use. [Runbear Slack setup](https://docs.runbear.io/channels/slack#setup)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| The ability to inspect and run the app yourself       | Carl documents a Slack app manifest and a Cloudflare Worker you deploy. Carl publishes its code in an open source repository. The current license permits internal use and excludes competing commercial use. Each version becomes available under Apache 2.0 after two years. [Carl self-host setup](/guides/self-hosted-slack-ai-bot) · [Carl license](https://github.com/hirecarl/carl/blob/main/LICENSE)                                                                                                                                                                                                                                                                                                                           |
| A choice of channels, triggers, and model credentials | Runbear's runtime determines the available channels, triggers, and model settings. The Claude Agent SDK runtime supports Slack mentions and DMs, but the per-connection Slack schedule option needs a different runtime. Runbear separately documents scheduled jobs in Event Triggers that can deliver to Slack. Check the trigger path you intend to use. Runbear lists BYOK on Business and Enterprise, and the key has to suit the runtime and model. [Runbear runtime matrix](https://docs.runbear.io/agents/runtimes) · [Slack trigger settings](https://docs.runbear.io/channels/chatbot-settings#slack-triggers) · [Runbear trigger builder](https://docs.runbear.io/triggers) · [Runbear pricing](https://runbear.io/pricing) |
| A model key without buying hosted agent credits       | Carl's self-host setup documents Anthropic and OpenRouter. Your model provider bills usage directly, and Cloudflare charges can still apply. The optional GitHub coding add-on needs Workers Paid. [Carl model setup](https://github.com/hirecarl/carl/blob/main/apps/agent/README.md#5-set-spend-limits-or-switch-to-openrouter) · [Carl coding add-on](https://github.com/hirecarl/carl/blob/main/apps/agent/README.md#4-enable-coding-and-analysis-on-workers-paid)                                                                                                                                                                                                                                                                 |

If your team needs a named support bot and a separately configured IT bot, start by testing that setup in Runbear. Its guides document configuring instructions per agent and deploying the agent to Slack. If the task is a scoped handoff or a read-only weekly Linear update and your team already operates Workers, try Carl in a test channel first. [Runbear agent instructions](https://docs.runbear.io/agents/instructions) · [Runbear Slack setup](https://docs.runbear.io/channels/slack) · [Carl workflow examples](https://github.com/hirecarl/carl#try-it) · [Carl deployment docs](https://github.com/hirecarl/carl/blob/main/apps/agent/README.md)

### Compare configurations without changing the task

| Control           | What to set for the first pass                                                           | Why                                                                                  |
| ----------------- | ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| Slack entry point | 1 approved workspace, 2 equivalent internal pilot channels, 1 per bot, explicit mentions | Confirms the intended Slack identity responds without seeing the other bot’s answer. |
| Instructions      | Same question, fixture and expected format                                               | Lets the reviewer score accuracy rather than prompt differences.                     |
| Tools             | No external connector for the first run                                                  | Establishes thread behavior before the source test.                                  |
| Response audience | Both replies remain in their test threads                                                | Establishes where readers can see each result.                                       |
| Operator          | Named person who can pause or remove the app                                             | Makes expansion and rollback practical.                                              |

If Runbear's channel selection looks different than expected, confirm the agent's runtime before changing models or recreating the app. Check the relevant row for Slack and the specific trigger you want. Runbear's docs separate Slack connection triggers from event-trigger workflows. For a recurring report, test the actual scheduling surface instead of assuming a bot that handles mentions also has a per-connection scheduled trigger. [Runbear runtime and channel matrix](https://docs.runbear.io/agents/runtimes) · [Runbear event triggers](https://docs.runbear.io/triggers)

## Run the same handoff before committing

Pick a Slack task that repeats and has an output someone can verify. Try this in a test channel. Tag each bot by name and paste the same fictional notes and instructions.

```text
Notes: The orders export returned a blank CSV in the demo account.
Support reproduced it twice. Rina proposed asking the reporting team
to investigate. Nobody accepted ownership.

Turn these notes into an engineering handoff. Include the confirmed issue,
what was checked, and the next step. Include the owner only if the
notes assign the task. Label missing information instead of guessing.
Reply in this thread. Do not send messages elsewhere or change any records.
```

Use two equivalent pilot channels, one per bot, so each bot starts without the other’s answer in its channel context. Have the same teammate post the same fixture in both channels, then score the replies without using either reply as input to the other test. Use a second teammate for the permission test below. The result should distinguish the confirmed blank export from a proposed investigation, leave the owner unset, and stay in the thread. Note how much the result needs editing. If you're considering role-specific bots, check whether teammates can identify and reach the right one without asking an admin. Runbear's dashboard editing roles and Slack connection restrictions are separate. If the named-user restriction is available in your workspace, try 2 controls: a permitted user starts a fresh request, and another user tries their own fresh request. If **Continue in threads** is enabled, check whether that second user can reply in an existing test thread. Check any smart-reply filter before treating a silent reply as a permission result. Runbear says its Claude Agent SDK runtime can accept ordinary replies in an already active thread even when the starter list is restricted. [Runbear member roles](https://docs.runbear.io/administration/members-and-roles) · [Runbear Slack connection restrictions](https://docs.runbear.io/channels/chatbot-settings#restricting-who-can-use-a-slack-connection)

For the source check, use a harmless Linear test issue. Use a read-only source grant where the selected tool supports it, or don't add the connector for this check. Compare the returned title and status against Linear. Runbear documents live Linear lookups and shared or per-user authorization where the tool supports it. Carl has workspace and private connections, with private results sent by DM. With 2 Slack users, record which source account reads the issue and which users can see the returned text. A bot name isn't a data boundary. [Runbear tool authorization](https://docs.runbear.io/agents/tools/overview) · [Carl connection setup](https://github.com/hirecarl/carl/blob/main/apps/agent/README.md#connect-services-with-mcp) · [Permissions checklist](/guides/slack-ai-bot-permissions)

## Score separate tests for bot identity and source access

Start by sorting the expected output before anyone runs the prompt. Confirmed: the blank CSV occurred in the demo account and was reproduced twice. Proposed: the reporting team may investigate. Unknown: no one accepted the task. If the second test bot can read the first bot's answer, the result no longer tests independent interpretation. Keep the expected answer in the review notes instead of the test conversations. Don't include real customer IDs.

For the Linear test, work with a source owner to create 2 synthetic issues with distinct markers, one shared and one restricted. First verify the allowed account can read both where authorized. Then use only the workspace or personal grant intended for the bot. Have a second teammate check what they can request as a fresh conversation and what they can already read in the test thread. Don't assume a second account should see the restricted result. If it does unexpectedly, pause the pilot and find which source identity and Slack audience were involved. [Runbear's shared and per-user tool authorization](https://docs.runbear.io/agents/tools/overview) · [Carl's connection scopes](https://github.com/hirecarl/carl/blob/main/apps/agent/README.md#connect-services-with-mcp)

| Misleading result                                        | Better check                                                                                                |
| -------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| “The bot didn't answer, so the member is blocked.”       | Compare a fresh allowed request, a fresh excluded request, and the reply policy in an existing test thread. |
| “The bot has a separate name, so it has separate data.”  | Show which account actually reads the source and verify the destination of the result.                      |
| “The issue didn't come back, so the restriction worked.” | First prove the same marker can be retrieved under a deliberately approved positive control.                |
| “We can deploy the bot, so we can maintain it.”          | Show which operator can restore the known test exchange after a controlled configuration change.            |

![The approved and second users run separate request tests. Verify the source account and Slack reply audience independently.](img/runbear-alternative/two-user-check.svg)

## Budget using the cost levers you will actually operate

For Runbear, record the plan, credit usage and expected model route. The vendor shows usage credits in its plan descriptions and discusses bringing your own key on eligible tiers. Don't merge the provider invoice and Runbear fees into a single assumed rate. Check the terms applicable to your plan and verify the real usage on the test. For a self-hosted Carl worker, count model requests and hosting costs separately, and include the time to own Slack setup, deployment and upgrades. A lower provider bill can still leave a higher operating cost if nobody has time to maintain it. [Runbear plans and credit billing](https://runbear.io/pricing) · [Runbear's November 2026 model billing update](https://runbear.io/changelog/2026-11-10-changelog) · [Carl's provider and cost controls](https://github.com/hirecarl/carl/blob/main/apps/agent/README.md#5-set-spend-limits-or-switch-to-openrouter)

Track the maintainer’s time as a separate line in the pilot. Ask them to disable and restore the test connection or route with a fresh fixture. The time it takes to bring back the same reply audience and source grants is more useful than a generic estimate for “self-hosting.”

Decide who owns the first expansion. If you evaluate a second named bot, add it only after the two owners can explain its separate instructions and grants. If you evaluate a single Carl instance, keep the first source limited and note who can review a new connection. Keep a way to turn off the pilot before you expand it to a larger audience. The first chosen product should pass the actual Slack workflow and access checks, not just sound good in the screenshot or sales demo.

Compare the [Tasklet alternative](/guides/tasklet-alternative) if incoming app events matter more than agent names. If credits are the buyer's concern, run the [Viktor alternatives pilot](/guides/viktor-alternatives) with the same Slack request and evaluation sheet.

## FAQ

### Does restricting who edits the Runbear agent also restrict who can message it?

No. Dashboard access controls who can work on the configuration. If your workspace has Runbear's named-user Slack restriction, set it for the relevant Slack connection and test new requests separately from replies to a thread. [Runbear dashboard access control](https://docs.runbear.io/agents/settings#access-control) · [Runbear Slack restrictions](https://docs.runbear.io/channels/chatbot-settings#restricting-who-can-use-a-slack-connection)

### Does Runbear support bringing your own model key?

Yes. Runbear's pricing page lists BYOK on Business and Enterprise. With BYOK you pay your provider directly. The pricing page says credits become a processing fee, while the settings guide says an agent on your own key uses no Runbear credits. The source pages differ, so confirm the current treatment for your workspace and runtime. A provider bill does not replace the Runbear subscription. With Carl self-hosted, budget separately for your model provider and Cloudflare. [Runbear pricing](https://runbear.io/pricing) · [Runbear API key settings](https://docs.runbear.io/agents/settings#api-key) · [Carl model setup](https://github.com/hirecarl/carl/blob/main/apps/agent/README.md#5-set-spend-limits-or-switch-to-openrouter)

### Does adding a Runbear agent to Slack index the channel history?

Slack chat and knowledge indexing are separate settings to inspect. Runbear's Slack knowledge setup indexes messages from selected channels and can apply a start and end date. A reply posted after that end date stays out even if the thread started earlier. If you need only current-thread intake, decide whether you need that extra historical source. If you do, test a dated synthetic message inside the window and another outside it before expanding the channel list. [Runbear's current Slack knowledge and sync rules](https://docs.runbear.io/agents/knowledge/slack) · [Runbear’s October 27 end-date release](https://runbear.io/changelog/2026-10-27-changelog)

### Do I need a different agent for each Slack channel?

Not necessarily. Decide whether the jobs need different instructions, tools, or access. Runbear documents a shared bot option as well as dedicated bots, and separate connections to Slack channels. For a Carl pilot, start in a single channel, keep connectors off until the reply works, and expand only after the access review. [Runbear Slack setup](https://docs.runbear.io/channels/slack) · Carl self-hosted setup
