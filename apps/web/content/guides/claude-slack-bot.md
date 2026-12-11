# How to set up a Claude Slack bot

If you want your team to tag `@Claude` in Slack, start with **Claude Tag** on a Claude Team or Enterprise plan. If you want to run the bot yourself and pay for model requests through your own Claude Console account, install a Slack app backed by **your own Anthropic API key**. Those are different setups. Claude Tag does not use a key you paste into Slack, and your paid Claude subscription does not cover API calls from your own bot. [Claude Tag launch](https://claude.com/resources/articles/claude-tag-generally-available-in-slack) · [Claude API billing](https://support.claude.com/en/articles/9876003-why-is-claude-api-usage-billed-separately-from-my-paid-claude-plan)

## Which Claude and Slack setup do you need?

| What you want to do                                              | What to set up                                                           | Who controls it                                                                                                                                                                                                                                                                |
| ---------------------------------------------------------------- | ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Let a team hand off work by tagging `@Claude` in a Slack channel | Claude Tag, generally available since December 8, 2026                   | A Claude organization Owner pairs the workspace. Channel work bills to that organization. [Claude Tag release](https://claude.com/changelog/claude-tag-in-slack-is-generally-available)                                                                                        |
| Use your linked Claude account without leaving Slack             | Use a 1-to-1 Claude DM or Slack assistant panel where enabled            | This is separate from the channel's tools. A linked user's 1-to-1 DM runs on their own account. [Claude Tag Help Center](https://support.claude.com/en/articles/15594475-what-is-claude-tag)                                                                                   |
| Bring Slack into a conversation that starts inside Claude        | Use the Slack connector in Claude                                        | This gives Claude tools such as drafting a Slack message with a preview. It does not turn on shared channel replies. [Claude interactive connectors](https://claude.com/resources/articles/interactive-tools-in-claude)                                                        |
| Host the Slack app and control its API bill                      | Run an app such as Carl in your Cloudflare account with a Claude API key | Your team owns the Slack app, the deployment and the Claude Console bill. [Carl self-host guide](https://github.com/hirecarl/carl/blob/main/apps/agent/README.md) · [Claude API account setup](https://support.claude.com/en/articles/8114521-how-can-i-access-the-claude-api) |

![Comparison of two Slack mention paths. Claude Tag uses organization settings and organization billing for channel work. Self-hosted Carl uses your Worker and bills model calls to your Claude Console account.](img/claude-slack-bot/mention-paths.svg)

A shared assistant can answer in a channel without giving everyone their own Claude seat, subject to your organization's controls. That does not make replies free. Claude Tag bills channel work and group DMs by usage. A 1-to-1 DM from a linked account bills to that account, while Anthropic documents a limited period in which unlinked users' 1-to-1 DMs may bill to the organization. Decide whether to allow DMs separately from your channel rollout. [Claude Tag launch and billing](https://claude.com/resources/articles/claude-tag-generally-available-in-slack) · [DM access controls](https://claude.com/docs/claude-tag/admins/restrict-access#allow-or-disable-direct-messages)

## Option 1. Set up Claude Tag in an internal Slack channel

### 1. Get both admins ready

You need a Claude organization Owner and a Slack workspace admin. The Owner runs setup in the Claude organization. The Slack admin runs the pairing command and can help get the app approved. Enable **Routines** in the Claude organization first. Without that setting, Claude may acknowledge mentions but will not do the work. Claude Tag is unavailable to organizations with Zero Data Retention, customer-managed encryption keys, or the specified HIPAA configuration for Claude Code and Cowork in local mode. [Claude Tag prerequisites](https://claude.com/docs/claude-tag/admins/setup-overview)

### 2. Pair the workspace, fund usage and launch

In the Claude admin settings, open **Claude Tag** and choose **Start setup**. Install or approve the Slack app, invite Claude into a channel and have the Slack admin send `@Claude connect` as a standalone message. Paste the resulting code in the Claude setup page within 15 minutes, then select **Pair workspace**. If it expires, request another code. If you leave after pairing, use **Resume setup**. [Claude Tag pairing instructions](https://claude.com/docs/claude-tag/admins/setup-overview)

Skip the optional GitHub step for a Slack-only pilot. Team plans need usage credits for channel work. Then select an internal public pilot channel on the launch screen if the picker is shown, finish **Launch Claude Tag** and confirm the bot is in the channel. Pairing alone does not activate channel replies. Check the monthly spending limit at launch or immediately afterward if setup did not show a limit picker. Add a separate pilot-channel limit where supported. [Claude Tag launch steps](https://claude.com/docs/claude-tag/admins/setup-overview) · [Claude Tag spending](https://claude.com/resources/articles/claude-tag-generally-available-in-slack)

### 3. Restrict where it answers and what it can read

The list you choose at launch does not restrict Claude to those channels. In **Claude's access > Channels > Slack**, if you see **Respond in all channels**, turn it off. Reset any workspace or other channel overrides to inherit the parent setting. Enable Claude Tag only on the chosen channel. If you instead see the older **Respond in channels** switch, blocked channel name patterns can exclude specific channels, but a blocklist is not a one-channel allowlist. Anthropic documents additional prerequisites for blocked patterns on Enterprise Grid. If you can't enforce the intended boundary, use a separate approved test workspace. [Claude Tag channel limits](https://claude.com/docs/claude-tag/admins/restrict-access#limit-claude-tag-to-specific-channels)

For the first test, choose **Only when @-mentioned** instead of asking Claude to watch the channel. Review the separate **Channels Claude can search** setting. By default, Claude can search public channels it has not joined. If the pilot is supposed to use only approved Slack context, set search to **Only channels Claude is in**, check for overrides and review the channels Claude has actually joined. Also leave guest and Slack Connect use off for the internal pilot and check DM settings separately. [Launch response settings](https://claude.com/docs/claude-tag/admins/setup-overview) · [Search and shared-channel controls](https://claude.com/docs/claude-tag/admins/restrict-access#limit-which-channels-claude-can-search)

### 4. Add tools only after the Slack-only test

Review inherited connections before assuming the pilot has none. When you need a connector, pick a single source and scope it to the pilot. Claude Tag can also use a linked member's personal connector in a channel where permitted, but treat the channel result as a separate sharing decision. Ask what will be visible before posting any output based on a personal source. An unattended channel routine uses shared connections, not the personal connector someone used in a previous request. [Claude Tag launch and connector access](https://claude.com/resources/articles/claude-tag-generally-available-in-slack) · [Personal connectors and channel routines](https://claude.com/resources/articles/claude-tag-now-supports-personal-connectors-in-channels)

## Option 2. Run a Slack bot with your own Claude API key

We build Carl, an open source Slack coworker you can self-host on Cloudflare. You operate the deployment, and Slack context used for a reply can still be sent to the configured model provider. The code is public and the current license allows internal self-hosting but restricts competing commercial use. Each version also becomes available under the open source Apache 2.0 license 2 years after its release. [Carl license](https://github.com/hirecarl/carl/blob/main/LICENSE) · [Carl repository](https://github.com/hirecarl/carl/blob/main/README.md) · [How Carl handles Slack context](https://github.com/hirecarl/carl/blob/main/apps/agent/README.md#slack-context-and-memory)

1. **Create and install a Slack app.** In Slack's app settings, choose **Create New App > From a manifest**. Pick a development workspace and use Carl's self-host manifest. After installation, find the signing secret in **Basic Information** and the **Bot User OAuth Token** in **OAuth & Permissions**. The first verifies incoming Slack requests. The second lets the app act as the bot. [Carl Slack app setup](https://github.com/hirecarl/carl/blob/main/apps/agent/README.md#1-create-the-slack-app)
2. **Get the API key and configure the Worker.** Create the key in the Claude Console account that should receive the bill. Store it as `ANTHROPIC_API_KEY`, with `SLACK_SIGNING_SECRET` and `SLACK_BOT_TOKEN` in the same Worker's secret settings. Never put the values in the manifest or a Slack message. For an explicit mention-only pilot, also set `CARL_CHANNEL_LEARNING=false` and `CARL_PROACTIVE_IDEAS=false`. Both default to on. Set the workspace and per-member limits before inviting testers. [Claude Console API access](https://support.claude.com/en/articles/8114521-how-can-i-access-the-claude-api) · [Carl Worker setup and defaults](https://github.com/hirecarl/carl/blob/main/apps/agent/README.md)
3. **Wire Slack events back to the Worker.** Open your Worker's HTTPS `/setup` page and replace the Slack app manifest with the prefilled JSON. If configuring manually, use its request URLs for **Event Subscriptions** and **Interactivity & Shortcuts**. Verify the Events API URL, save, reinstall the app after the manifest change and update the Worker if Slack gives you a different bot token. Invite Carl to your test channel and mention it in a thread. [Carl Slack connection instructions](https://github.com/hirecarl/carl/blob/main/apps/agent/README.md#3-connect-slack)

Carl's guide documents a CLI deploy path for the base Worker. The base Worker is enough for Slack replies. You do not need to turn on the optional coding setup or grant repository access to run the first test. [Carl deployment guide](https://github.com/hirecarl/carl/blob/main/apps/agent/README.md)

## Worked example. Turn a thread into 2 handoffs

Use fictional notes. In `#bot-pilot`, post “Mira will test the CSV export on Friday.” Reply underneath with “The help article needs an update. No owner has been assigned.” In the same thread, substitute your bot's name and send this prompt.

> @Claude Use only the messages in this thread. Return 2 rows with Task, Owner and Due. Use “Unknown” when the notes don't say. Don't use connectors, create tickets, or post anywhere else.

This is a proposed test, not a result we ran. Use its expected output as a grading key.

| Task                    | Owner   | Due     |
| ----------------------- | ------- | ------- |
| Test the CSV export     | Mira    | Friday  |
| Update the help article | Unknown | Unknown |

![Three pilot checks in order. The bot returns 2 accurate rows in the intended thread, stays silent or shows a disabled notice in the excluded channel, then tests 1 read-only connector before any write access is added.](img/claude-slack-bot/pilot-checks.svg)

Check the destination before checking the wording. A correct answer posted to the channel instead of the thread still fails the test. Then check that the bot didn't make up a second owner or turn Friday into a calendar date. Review available activity records for tool use. For Claude Tag, an Owner can check **Organization settings > Claude Tag > Activity** for calls under the agent identity. The answer's text alone cannot prove that no tool was called. [Claude Tag activity records](https://support.claude.com/en/articles/15594475-what-is-claude-tag)

On Claude Tag, check the channel policy with the same harmless mention in an otherwise eligible internal control channel where Claude is a member but the policy disables it. A disabled notice is not a work reply. A test in a channel the app has never joined cannot show the policy is working. For Carl's membership test, use a channel where you have not invited Carl and leave channel learning off. The two negative tests check different things. [Claude Tag scope behavior](https://claude.com/docs/claude-tag/admins/restrict-access#quiet-or-remove-claude-tag) · [Carl channel membership and learning](https://github.com/hirecarl/carl/blob/main/apps/agent/README.md#slack-context-and-memory)

## Troubleshooting

| Symptom                                        | First check                                                                                                                                                                                                                                                                                                                                                  |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Claude says the workspace isn't set up         | Confirm the correct Claude organization is paired and launched, not merely installed in Slack. Check Routines and Team credits. [Claude Tag setup](https://claude.com/docs/claude-tag/admins/setup-overview)                                                                                                                                                 |
| Claude answers elsewhere but not in the pilot  | Check that the app joined, that the channel's enable setting did not inherit an off value, and that your test member can invoke it. A guest or Slack Connect channel has separate rules. [Claude Tag channel controls](https://claude.com/docs/claude-tag/admins/restrict-access)                                                                            |
| Slack will not verify Carl's Events API URL    | Check that the HTTPS address belongs to the deployed Worker and matches `/setup`. Check the signing secret comes from that same Slack app. [Carl Slack setup](https://github.com/hirecarl/carl/blob/main/apps/agent/README.md#3-connect-slack)                                                                                                               |
| Carl's event URL verifies but no reply appears | Confirm membership and the bot event subscriptions. Check the Worker logs to separate missing event delivery from an error calling the model. Confirm the installed bot token, Console billing and Carl's spend limits without putting secret values in logs. [Carl Worker and spend setup](https://github.com/hirecarl/carl/blob/main/apps/agent/README.md) |

## Checklist before expanding the pilot

- Name the person who owns Slack access and the person who checks usage and spend.
- Record the allowed reply audience, search scope, and which DMs or shared channels should work.
- Check the positive and negative test results. Resolve differences between intended and observed behavior before adding real data.
- Add 1 read-only connector with a test record that the pilot can see and a control record outside its scope. Don't add write access merely to get a successful read.
- Record the stop procedure. For Claude Tag, start with the channel switch. For a self-hosted pilot, keep an admin available to remove the app from the channel and manage the Worker. [Claude Tag quiet and removal controls](https://claude.com/docs/claude-tag/admins/restrict-access#quiet-or-remove-claude-tag)

Check the [self-hosted Slack AI bot walkthrough](/guides/self-hosted-slack-ai-bot) if you choose your own model key. Use the [bot permissions checklist](/guides/slack-ai-bot-permissions) for an audience test. To compare the native Slack baseline, read the [Slack AI alternative guide](/guides/slack-ai-alternative).

## FAQ

### Does the old Claude Code in Slack still work?

No. Anthropic retired the earlier Claude Code in Slack flow. The general Claude in Slack app switched to the Claude Tag experience on August 3, 2026, before Claude Tag reached general availability in December. Team and Enterprise users can use Claude Tag for coding when the organization enables it and grants repository access. This is separate from using the Slack connector to bring Slack into a conversation in Claude. [Claude Code migration](https://code.claude.com/docs/en/slack) · [Claude in Slack transition](https://support.claude.com/en/articles/15594475-what-is-claude-tag) · [Claude interactive connectors](https://claude.com/resources/articles/interactive-tools-in-claude)

### Can I make a Claude Slack bot without Claude Team?

Yes, if you're building a separate Slack app backed by the Claude API. Set up a Claude Console account and API key for the app. A personal Claude subscription won't pay its API bill, and it won't let you launch Claude Tag for a workspace. [Claude API access](https://support.claude.com/en/articles/8114521-how-can-i-access-the-claude-api) · [Separate API billing](https://support.claude.com/en/articles/9876003-why-is-claude-api-usage-billed-separately-from-my-paid-claude-plan) · [Claude Tag eligibility](https://claude.com/docs/claude-tag/admins/setup-overview)

### Can Claude Tag answer in private or Slack Connect channels?

An internal private channel can use Claude after the app has been added and the applicable controls allow it. That does not put private channels into workspace search. Slack Connect replies are off by default. Review channel-specific connectors before enabling replies in a shared channel because people from the other organization may be able to invoke Claude and read the output. [Claude Tag channel restrictions](https://claude.com/docs/claude-tag/admins/restrict-access) · [Slack Connect release](https://claude.com/changelog/claude-tag-slack-connect)

### Can the bot open a pull request?

Claude Tag can open a draft PR with appropriate GitHub write access. If all you need is repository Q&A, Anthropic also offers read-only GitHub access. Carl's optional coding workflow needs Workers Paid, Docker during sandbox setup and a private GitHub App. Carl can open a PR on a new branch but cannot push to the default branch or merge. [Claude Tag launch](https://claude.com/resources/articles/claude-tag-generally-available-in-slack) · [Claude Tag read-only GitHub access](https://claude.com/changelog/claude-tag-read-only-github-access) · [Carl coding setup](https://github.com/hirecarl/carl/blob/main/apps/agent/README.md#4-enable-coding-and-analysis-on-workers-paid)
