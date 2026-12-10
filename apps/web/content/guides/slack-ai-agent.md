# A Slack AI agent for work your team can review

Start by tagging `@Carl` in a thread your team already understands. Ask it to separate the decision from the discussion, link the evidence, and leave anything unresolved marked unknown. That's a better first test than connecting every app and asking for a company-wide report. You can tell whether the result is right, and teammates can correct it where the work happened. Carl is an open source Slack AI agent. You can try the hosted version or self-host on Cloudflare. If an open source license matters to your team, read Carl's terms before choosing. The source is public and the license permits internal use but restricts competing commercial use. [Carl on GitHub](https://github.com/hirecarl/carl/blob/main/README.md) · [License terms](https://github.com/hirecarl/carl/blob/main/LICENSE)

## Choose the tool for the job

A Slack AI agent takes a request in Slack and produces an answer or does a task within the access you've configured. The distinction that matters is what you want back. A recap you need to read once, a handoff your team needs to review, and a code change are 3 different jobs. Start with the one you actually have.

| If you need…                                             | Start with…                                                                                                                                                                                                                                                                                                                                                      | Check before committing                                                                 |
| -------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| A quick recap for yourself                               | Ask Slackbot to recap a channel or thread if it's available on your plan. [Slack's January 2026 feature drop](https://slack.com/intl/en-sg/blog/news/feature-drop-jan26)                                                                                                                                                                                         | Does it answer your question without creating another artifact to maintain?             |
| An answer across Slack conversations you can already see | Slackbot, Slack's built-in personal agent. [How Slackbot uses Slack context](https://slack.com/blog/productivity/how-we-rebuilt-slackbot)                                                                                                                                                                                                                        | Can you open the cited messages and check the answer yourself?                          |
| A form-driven process with a fixed route                 | Workflow Builder. Slack documents AI steps and a review step before generated content goes to downstream tools. [Slack's Workflow Builder announcement](https://slack.com/blog/news/agents-in-workflow-builder)                                                                                                                                                  | Who handles the review, and what happens if they don't act?                             |
| A handoff the whole channel can check                    | Carl tagged in the original thread. A Slack-only handoff does not need a Linear or GitHub connection. [Carl's Slack context](https://github.com/hirecarl/carl/blob/main/apps/agent/README.md#slack-context-and-memory)                                                                                                                                           | Does the reply distinguish agreements from suggestions and link the evidence?           |
| A recurring brief or a proposed code change              | Pilot Carl with a Linear read-only connection for the brief, or test the separate GitHub coding add-on for a PR. [Connected services](https://github.com/hirecarl/carl/blob/main/apps/agent/README.md#connect-services-with-mcp) · [Coding add-on](https://github.com/hirecarl/carl/blob/main/apps/agent/README.md#4-enable-coding-and-analysis-on-workers-paid) | Can the people who receive the result see the source? Who checks it before anyone acts? |

## Set up the smallest pilot

1. **Pick the review channel and reviewer.** Use an internal test channel that isn't shared through Slack Connect. Pick 1 person who knows the answer and 1 person who needs the handoff. Give them a short thread with a decision, a tentative suggestion, and a missing detail. If the person receiving the handoff can't tell what's unsettled, the pilot hasn't succeeded.
2. **Choose hosted or self-hosted.** The hosted version is at [HireCarl](https://hirecarl.com/). To self-host, create a Slack app from Carl's manifest in the test workspace and install it, with workspace approval if required. Deploy the Worker with your Slack signing secret, bot token, and model credentials. Open the Worker's `/setup` page and apply the prefilled Slack manifest. In Slack, verify the Events API URL and save. If Slack issues a new bot token after reinstalling, update the Worker secret. Keep credentials out of the test thread. [Carl's self-host deployment steps](https://github.com/hirecarl/carl/blob/main/apps/agent/README.md#1-create-the-slack-app)
3. **Isolate the test.** Leave external tools disconnected. For the self-hosted pilot, set `CARL_CHANNEL_LEARNING=false` so facts from public-channel learning don't muddy the result. Carl can still read the current conversation when asked. Set a small workspace and member spending limit for that pilot. These settings cover Carl's metered model and sandbox usage, not every possible provider or hosting bill. [Carl's data handling](https://github.com/hirecarl/carl/blob/main/PRIVACY.md) · [Spend limits](https://github.com/hirecarl/carl/blob/main/apps/agent/README.md#5-set-spend-limits-or-switch-to-openrouter)
4. **Verify the 2 entry points separately.** First send Carl's app a DM with a harmless test prompt. Then invite the app to the test channel, select its actual mention in Slack, and ask inside a thread. Seeing the DM work doesn't prove the channel setup works. Slack uses different events for DMs and channel mentions. [Carl's Slack setup](https://github.com/hirecarl/carl/blob/main/apps/agent/README.md#3-connect-slack) · [Carl's Slack event subscriptions](https://github.com/hirecarl/carl/blob/main/apps/agent/slack-manifest.selfhost.json)

## Worked example: Turn a messy thread into a handoff

Put these 3 fictional lines into one thread. Use real Slack messages for the exercise so the reviewer can actually open the citations.

> Maya proposes moving exports to CSV on Friday.  
> Luis approves CSV, but says Friday is not confirmed.  
> Maya volunteers to draft the migration checklist. Nobody sets a due date.

Then ask in a reply:

> @Carl Write a handoff with 4 fields: decision, next action, owner and due date, and open question. Link the supporting Slack message for each fact. Don't infer a deadline. Flag any disagreement or missing evidence. Don't update a tracker.

![Thread evidence map. Luis's reply supports the CSV decision and leaves the launch date open. Maya's later reply supports her checklist ownership but gives no due date.](img/slack-ai-agent/thread-evidence.svg)

The target is **CSV approved**, **Maya owns the migration checklist**, **checklist due date unknown**, and **launch date unconfirmed**. If the reply calls Friday a deadline, follow the citation. If it points to Maya's proposal, Carl treated a suggestion as an agreement. If it can't see Luis's reply at all, fix context and rerun the same question. Those problems need different fixes.

Now run the same question from a new top-level message, linking the original same-channel message. That tests whether a teammate can reopen the handoff without scrolling. Carl documents up to 12 preceding messages for a new channel mention and inclusion of the linked thread for a same-channel link. A correct answer alone doesn't prove the link worked. Verify the cited reply. For a stronger control, place more than 12 unrelated top-level messages between the original and the test and leave channel learning off. [Carl's thread context and memory](https://github.com/hirecarl/carl/blob/main/apps/agent/README.md#slack-context-and-memory)

Score each run on 4 checks. Did the answer preserve the decision, name the right owner, leave missing dates unknown, and link evidence the reviewer can open? Track correction time too. If writing the handoff yourself takes 2 minutes and reviewing the reply takes 3, don't scale the prompt just because it sounds good.

## Add Linear on demand before scheduling

If teammates repeatedly build the same status report, connect only the source the report needs. In the self-hosted setup, set the agent's public origin and the encryption secret as documented. A Slack workspace admin or owner can run `@Carl connect linear`, follow the setup link from Carl's DM within 15 minutes, and choose read-only on Linear's consent screen. The default is a workspace connection. Add `private` to restrict the connection to your Slack account. Answers using a private connection go to you by DM, which is not the path for a shared channel report. [Carl's MCP connection setup](https://github.com/hirecarl/carl/blob/main/apps/agent/README.md#connect-services-with-mcp)

> @Carl Use Linear to recap [team/project] for [start date and time] to [end date and time] in [time zone]. List issues completed in that window, issues currently in progress, and issues currently blocked. Define blocked as [our status or label]. Link every issue. State the time you checked the current status. If access failed, say what you couldn't check. Don't change issues.

Try 3 test records. An issue completed Tuesday belongs in completed. A blocked issue with no owner belongs in blocked with the owner marked unknown. An issue completed last month but edited Tuesday should not appear as a new completion. Agree up front whether a blocked issue can also count as in progress. Never interpret “Done” as “deployed” without deployment evidence.

![Pilot gates for a scheduled report. A person first checks an on-demand report against Linear, then checks the confirmation, the test reply, and the first actual delivery. Failed checks lead back to the relevant setup step.](img/slack-ai-agent/report-pilot-gates.svg)

After the manual report passes, ask Carl in the intended destination channel to run it every Friday at 15:00, with an explicit reporting window such as the previous 7 days. Read the proposal, especially the destination, next run in your Slack time zone, and estimated cost. Reply `confirm` in the same thread within 30 minutes. Carl documents an immediate charged test run for recurring schedules. That test can read the source, but it doesn't replace checking the first real delivery in the destination channel. Inspect the history with `@Carl schedule runs <id>` or pause the schedule with `@Carl schedule pause <id>` if the audience or source changes. [Carl's scheduled task instructions](https://github.com/hirecarl/carl/blob/main/apps/agent/README.md#scheduled-tasks)

## Keep the GitHub pilot separate

A read-only GitHub connection is separate from the coding add-on. If your job is to propose a change, Carl documents a Workers Paid sandbox and a private GitHub App. Install the app only on the test repository you intend to use. Carl documents that workspace members can request PRs on selected repositories and that Slack Connect guests can mention Carl in shared channels. That's a reason to run the test in an internal channel and scope the installation at the repository, not just rely on a prompt asking Carl to stay in bounds. [Read-only integrations](https://github.com/hirecarl/carl/blob/main/apps/agent/README.md#connect-services-with-mcp) · [Coding setup and access boundaries](https://github.com/hirecarl/carl/blob/main/apps/agent/README.md#4-enable-coding-and-analysis-on-workers-paid)

Start with an issue that names one visibly wrong behavior, such as a typo in the exports empty state. Link the issue in the mention and ask for the smallest change plus the actual test result. Open the PR, check that the diff only touches the intended behavior, and rerun the relevant test if the run matters for the merge. A reply that says “not run” is more useful than one that claims a pass you can't verify. Carl opens a PR on a new branch and blocks merges and default-branch writes. The maintainer still owns review and merge. [Carl's GitHub coding flow](https://github.com/hirecarl/carl/blob/main/apps/agent/README.md#4-enable-coding-and-analysis-on-workers-paid)

## Troubleshoot based on what failed

| Symptom                                                 | First useful check                                                                                                                                                                                                                                                                                                                                                                                 |
| ------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The DM works, but the channel is silent                 | Check the app is in the channel and that Slack resolved the real mention. For self-hosting, confirm the verified Events API URL and the bot's `app_mention` subscription. [Carl's Slack event subscriptions](https://github.com/hirecarl/carl/blob/main/apps/agent/slack-manifest.selfhost.json) · [Carl's setup](https://github.com/hirecarl/carl/blob/main/apps/agent/README.md#3-connect-slack) |
| The reply sounds right but leaves out the decision      | Ask inside the source thread or include its same-channel permalink, then open the citations. Compare the exact passage with the answer before changing the prompt. [Carl's context behavior](https://github.com/hirecarl/carl/blob/main/apps/agent/README.md#slack-context-and-memory)                                                                                                             |
| Linear returns no blockers when you know there are some | Test one known issue by link. Check the connection state with `@Carl connections`, and have the admin or private connection owner reconnect if authorization expired. Then verify team, dates, and the definition of blocked. [Carl's connection commands](https://github.com/hirecarl/carl/blob/main/apps/agent/README.md#connect-services-with-mcp)                                              |
| The scheduled test worked but the report didn't show up | Check the destination and next run with `@Carl schedules`. Inspect the run history before making a second schedule. If Carl paused it for a spending limit, resolve that limit before resuming. [Carl's schedule commands](https://github.com/hirecarl/carl/blob/main/apps/agent/README.md#scheduled-tasks)                                                                                        |

## Checklist before giving the agent more work

- [ ] Run the same prompt on at least 3 known examples, including 1 where the right answer is unknown.
- [ ] Have a second reader open the citations and confirm the reply landed where it should.
- [ ] Check both what the app can read and who can see what it returns. A read-only grant prevents writes but doesn't make a shared post private.
- [ ] Name the person who reviews the handoff, owns the schedule, or merges the PR. These can be different people.
- [ ] Compare correction time and run cost with the manual process. Add just 1 new tool, channel, or schedule when the simpler pilot passes.

For a first run with a known answer, use this [Slack thread summary test](/guides/slack-thread-summary). Then compare [Slack AI alternatives](/guides/slack-ai-alternative) or follow the [self-hosted Slack AI bot setup](/guides/self-hosted-slack-ai-bot) if your team needs to run the service.

If the first thread checks out, try a read-only [Linear issue digest in Slack](/guides/linear-slack-summary) before you turn on recurring delivery.

If you're specifically testing Claude compatibility, use the [Claude Slack bot guide](/guides/claude-slack-bot) to distinguish a vendor app from a bot you host.

## FAQ

### Is Slackbot the same as a Slack AI agent you install?

Slackbot is Slack's built-in personal agent. A separate agent is its own app with its own access and configuration. Slackbot is a reasonable starting point when you need an answer based on your Slack context. Try an added app when the task needs a different deployment model or a specific reviewable result. [Slack’s account of rebuilding Slackbot](https://slack.com/blog/productivity/how-we-rebuilt-slackbot)

### Can an AI agent read private Slack channels or DMs?

Don't assume an installed bot can see everything you can see. Check the scopes in its manifest and test access with a regular teammate. For example, Carl can answer a DM you send to the app. It can also use messages from the channel you're viewing in split view if it already has access to that channel. Its optional background learning is limited to public channels. Test a private channel separately before depending on it for a report. [Carl's Slack context](https://github.com/hirecarl/carl/blob/main/apps/agent/README.md#slack-context-and-memory) · [Carl's data handling](https://github.com/hirecarl/carl/blob/main/PRIVACY.md)

### Can I bring my own model API key?

Yes. Carl documents Anthropic and OpenRouter for command-line self-host setup. With encrypted key storage configured, a workspace admin can also manage Anthropic, OpenAI, Google Gemini, or OpenRouter keys in Carl's Slack Home tab. Price the model calls and hosting for your actual workload and check the provider's data terms before using real team messages. [Model and key setup](https://github.com/hirecarl/carl/blob/main/apps/agent/README.md#5-set-spend-limits-or-switch-to-openrouter)

### Do I need an agent for a weekly reminder?

If the text never changes, use a reminder or a simple scheduled workflow. Slack's `/remind` command is one option. Use an agent when the message depends on changing evidence, such as issues completed since the last update, and readers need something they can verify. [Slack's April 2026 reminder update](https://slack.com/help/articles/115004846068-Slack-updates-and-changes) · [Carl's scheduled tasks](https://github.com/hirecarl/carl/blob/main/apps/agent/README.md#scheduled-tasks)
