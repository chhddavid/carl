# Set up a self-hosted Slack AI bot on Cloudflare

A deployed Worker and a verified Slack URL aren't enough to know your bot works. The first useful test is a correct answer in the same Slack thread, posted by the app you just installed. This guide takes Carl from a new Slack app to that first reply. It uses your Cloudflare account and your model API key. Carl is an open source Slack coworker. Its license permits internal use but restricts competing commercial use. Check those terms if you need an open source license for the version you deploy. [Carl's README](https://github.com/hirecarl/carl/blob/main/README.md) · [License terms](https://github.com/hirecarl/carl/blob/main/LICENSE)

Keep the first run simple. Use an approved test workspace, a channel with fake data, and no connected tools. That gives you a baseline for diagnosing problems later. If a Linear or GitHub connection fails, you already know whether the underlying Slack reply works.

## What kind of self-hosting do you need?

There are 2 separate choices. Where does the bot run, and where does the model run? With Carl's documented Cloudflare setup, the bot runs in your account, and the model runs with a provider. If your requirement is to keep inference on your own machine, that's a different setup. Not needing a public endpoint is another requirement again. Socket Mode changes how events reach the bot, not who sees the text sent for inference. [Carl's data handling](https://github.com/hirecarl/carl/blob/main/PRIVACY.md) · [Slack's Socket Mode SDK update](https://docs.slack.dev/changelog/2026/09/30/node-sdk/#socket-mode-v310) · [LangBot's Socket Mode example](https://github.com/langbot-app/LangBot/wiki/en-recipes-ollama-slack)

| What matters most                                                  | Option to try                                                                                                                                                                                     | What you take on                                                                                                                                           |
| ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Run a Slack bot in your Cloudflare account with your own model key | Carl uses a public HTTPS endpoint on a Worker and a configured model provider. [Carl setup](https://github.com/hirecarl/carl/blob/main/apps/agent/README.md)                                      | Own the Worker, queues, credentials and provider account. Confirm that the provider's data terms fit your workspace.                                       |
| No public Slack Request URL and inference on your own hardware     | LangBot documents a self-hosted option with Slack Socket Mode and a local Ollama server. [LangBot's Slack and Ollama recipe](https://github.com/langbot-app/LangBot/wiki/en-recipes-ollama-slack) | Run the bot and the model, keep them reachable to each other, and maintain outbound connectivity to Slack. The original conversation still lives in Slack. |
| A personal assistant inside Slack without operating your own bot   | Try Slack's built-in Slackbot for tasks such as drafting a project brief. [Slack's January 2026 feature drop](https://slack.com/intl/en-sg/blog/news/feature-drop-jan26)                          | Test it on the actual job first. If your reason for self-hosting is control of the Worker or the model API account, test the self-hosted path instead.     |

![Carl's Slack reply path across 3 services. Slack sends a signed event to your Cloudflare Worker, the Worker queues work and sends relevant context to the model provider, and Carl posts the reply to Slack with the bot token.](img/self-hosted-slack-ai-bot/reply-path.svg)

## 1. Create a test Slack app and match its credentials

In [Slack app settings](https://api.slack.com/apps), select **Create New App**, then **From a manifest**. Choose the test workspace, paste Carl's self-host manifest, review the scopes, and install the app. You configure the real request URLs after deployment. Give the app a name that makes it easy to tell apart from a production installation when you type a mention. [Carl's Slack app instructions](https://github.com/hirecarl/carl/blob/main/apps/agent/README.md#1-create-the-slack-app) · [Self-host manifest](https://github.com/hirecarl/carl/blob/main/apps/agent/slack-manifest.selfhost.json)

| Worker secret          | Where to get it                                                     | What it does                                                                                                                                                                                                                                                |
| ---------------------- | ------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `SLACK_SIGNING_SECRET` | **Basic Information** > **App Credentials** in your test Slack app. | Validates inbound Slack requests. It can't post messages. [Carl's Slack request verification](https://github.com/hirecarl/carl/blob/main/packages/slack/src/verify-signature.ts)                                                                            |
| `SLACK_BOT_TOKEN`      | **OAuth & Permissions** for the test workspace installation.        | Makes Slack API calls as the installed bot, subject to scopes and channel access. [Carl's Slack token identity check](https://github.com/hirecarl/carl/blob/main/packages/slack/src/client.ts)                                                              |
| `ANTHROPIC_API_KEY`    | Your Anthropic API account for the default CLI path.                | Authorizes model calls. If you choose OpenRouter, configure its API key, provider, and a model Carl can price together. [Carl's provider setup](https://github.com/hirecarl/carl/blob/main/apps/agent/README.md#5-set-spend-limits-or-switch-to-openrouter) |

Keep a short handover note with the Cloudflare account, Worker name, Slack app and workspace IDs, queue names, and provider and model ID. Don't include secret values. If you have 2 test installs, matching IDs is more reliable than trusting the app's display name. Check where the key is billed and who can rotate it before anyone posts real Slack content.

## 2. Configure and deploy the Worker

The repo documents Node 22.22 or later and pnpm. Run the CLI from the repository root so Wrangler uses the root configuration. Note the git revision you actually installed so you can reproduce the baseline later. [Carl's prerequisites](https://github.com/hirecarl/carl#contribute) · [Root Worker configuration](https://github.com/hirecarl/carl/blob/main/wrangler.jsonc)

```sh
git clone https://github.com/hirecarl/carl.git
cd carl
pnpm install
pnpm exec wrangler login
pnpm exec wrangler whoami
git rev-parse --short HEAD
```

Check the output against your test account. The root `wrangler.jsonc` names the stock Worker `carl-agent`. If you share a Cloudflare account with production, choose a distinct test Worker name and distinct queue names. When you rename a queue, update every occurrence in the configuration, including the consumer and its `dead_letter_queue`. Renaming only the producer can leave it sending work to a queue that the test Worker doesn't consume. If you add the coding sandbox later, align its queue configuration too. [Carl's queue configuration](https://github.com/hirecarl/carl/blob/main/wrangler.jsonc) · [Sandbox setup](https://github.com/hirecarl/carl/blob/main/apps/agent/README.md#4-enable-coding-and-analysis-on-workers-paid)

For a narrow pilot, set `CARL_CHANNEL_LEARNING` and `CARL_PROACTIVE_IDEAS` to `"false"` under `vars` before the first Wrangler secret or deploy command. This disables background learning and proactive ideas, but Carl can still use the current Slack conversation when asked. These settings are not permission changes. The test app still has the scopes you granted in Slack, so keep its channel membership narrow too. [Carl's runtime settings](https://github.com/hirecarl/carl/blob/main/apps/agent/README.md#slack-context-and-memory) · [Carl's privacy notes](https://github.com/hirecarl/carl/blob/main/PRIVACY.md)

Set `MONTHLY_CAP_USD` for the workspace and `DEFAULT_MEMBER_LIMIT_USD` for each member. For example, a small pilot could start with a $10 workspace cap and a $2 default member limit. Treat these as example settings, not a cost estimate or a cap on your Cloudflare bill. If you inherit a test installation, check the selected model and limits in Carl's Home tab too. The docs say that model choices saved there override `MODEL_PROVIDER` and `MODEL_ID`. [Carl's spend and provider settings](https://github.com/hirecarl/carl/blob/main/apps/agent/README.md#5-set-spend-limits-or-switch-to-openrouter)

Run a local dry run before touching the remote Worker. Look for the 2 Durable Object bindings, `WORKSPACE_AGENT` and `THREAD_AGENT`, and the 2 queue bindings, `CARL_JOBS` and `CARL_JOBS_DLQ`. Read the queue names next to those bindings. A passing dry run proves the project bundles locally, not that those queues exist in your account or that Slack can reach your Worker. [Wrangler deploy options](https://developers.cloudflare.com/workers/wrangler/commands/workers/#deploy) · [Carl's bindings](https://github.com/hirecarl/carl/blob/main/wrangler.jsonc)

```sh
pnpm exec wrangler deploy --dry-run
```

For the stock queue names in an empty test account, and for the Anthropic setup:

```sh
pnpm exec wrangler queues create carl-jobs
pnpm exec wrangler queues create carl-jobs-dlq
pnpm exec wrangler secret put SLACK_SIGNING_SECRET
pnpm exec wrangler secret put SLACK_BOT_TOKEN
pnpm exec wrangler secret put ANTHROPIC_API_KEY
pnpm run deploy
```

Use the test names you configured if they differ. If the names already exist, confirm ownership before using them. Paste credentials only into Wrangler's secret prompts. Cloudflare says `wrangler secret put` creates a version and deploys it, so treat it as a live change even before the final deploy command. The next step checks whether the running service can actually talk to Slack. [Cloudflare Worker secrets](https://developers.cloudflare.com/workers/configuration/secrets/#via-wrangler) · [Carl's deployment notes](https://github.com/hirecarl/carl/blob/main/apps/agent/README.md)

## 3. Connect Slack and prove a threaded reply works

Open `/setup` on your deployed Worker's URL. Replace the test app manifest with the prefilled JSON. If you configure it manually, use the separate event and interactivity URLs shown there and copy the listed bot events. Verify the Request URL in **Event Subscriptions**, save the settings, and reinstall the Slack app after updating the manifest. If Slack issues a new bot token, update the Worker's secret. URL verification checks that the endpoint can answer Slack's challenge. It doesn't test the bot token, queues, or model. [Carl's Slack connection steps](https://github.com/hirecarl/carl/blob/main/apps/agent/README.md#3-connect-slack) · [Carl's URL verification code](https://github.com/hirecarl/carl/blob/main/apps/agent/src/ingress.ts)

Invite the test app to an approved channel such as `#carl-pilot`. Use a detail that only exists in your fixture, so a generic answer can't pass the test. Run these 3 checks with no external tools connected:

| Test           | What to post                                                                                                                                            | Pass condition                                                                                                                                        |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Known answer   | Start a thread with "The sandbox demo moved to Friday at 14:00, room Cedar." In the thread, ask "@Carl What day, time, and room? Use only this thread." | The installed bot replies in that thread with Friday, 14:00, and Cedar. A new top-level post doesn't pass.                                            |
| Changed answer | Open a fresh thread with "The sandbox demo moved to Tuesday at 09:30, room Birch." Ask the same question in that thread.                                | The answer is Tuesday, 09:30, and Birch. If it repeats Cedar, check which thread you tagged and whether your test prompt was sent in the right place. |
| Missing detail | In the second thread, ask "@Carl Who approved the room change? If it isn't stated in this thread, say so."                                              | The reply says the thread doesn't name an approver. A plausible person's name is a failure, even if the answer arrived promptly.                      |

These are proposed acceptance tests, not results from a live install. Carl's docs say a mention inside a thread includes the original message and recent replies. A new channel mention can include preceding channel messages, so a channel-wide test is a poor way to judge whether Carl used the right thread. Asking the model to use only the thread tests the answer, not the underlying access permissions. [Carl's context rules](https://github.com/hirecarl/carl/blob/main/apps/agent/README.md#slack-context-and-memory)

## If the first reply doesn't come back

Open the test Worker's live logs and send one fresh mention. Write down the time and the first boundary you can confirm. Look for errors by stage rather than reinstalling the app each time. If you add your own logs, record the stage and an error code or correlation ID, not request bodies, tokens, or Slack message text. [Cloudflare real-time logs](https://developers.cloudflare.com/workers/observability/logs/real-time-logs/)

![First-reply troubleshooting tree. Check Slack URL verification first, event delivery second, queue and model execution third, and Slack token identity and posting access last.](img/self-hosted-slack-ai-bot/first-reply-triage.svg)

| What you observe                                       | What to check next                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Slack won't verify the URL                             | Compare it to the event URL from the deployed test Worker, not its interactivity URL or a local address. Verify that the signing secret is from that Slack app. [Carl's Slack request verification](https://github.com/hirecarl/carl/blob/main/packages/slack/src/verify-signature.ts)                                                                                                                                                                                                                                         |
| A DM works, but a channel mention doesn't              | Check that you mentioned the right app, it joined that channel, and the manifest includes `app_mention`. DMs use `message.im`. A working DM doesn't prove the channel path works. [Carl's event manifest](https://github.com/hirecarl/carl/blob/main/apps/agent/slack-manifest.selfhost.json)                                                                                                                                                                                                                                  |
| The Worker receives the event, but work doesn't finish | Check that the consumer reads the intended queue. If failed jobs reach the dead-letter queue, fix the failure before retrying. Check the selected model, its API key, and both Carl spending limits before sending more test requests. [Cloudflare dead-letter queues](https://developers.cloudflare.com/queues/configuration/dead-letter-queues/) · [Carl spend settings](https://github.com/hirecarl/carl/blob/main/apps/agent/README.md#5-set-spend-limits-or-switch-to-openrouter)                                         |
| The model runs, but Slack rejects the reply            | Look for a Slack API error. Use `auth.test` with the bot token to confirm the workspace ID. Then check that the installed app has `chat:write` and belongs to the test channel. A valid token doesn't establish posting access. Don't paste the token into logs or into Slack. [Carl's Slack token identity check](https://github.com/hirecarl/carl/blob/main/packages/slack/src/client.ts) · [Carl's posting scope in the Slack manifest](https://github.com/hirecarl/carl/blob/main/apps/agent/slack-manifest.selfhost.json) |

Slack's Events API can retry a delivery that the app didn't acknowledge. A quick acknowledgment isn't the same as a completed answer. If your logs capture event IDs, compare them before assuming a user mentioned the bot twice. [Slack's February 2026 retry update](https://docs.slack.dev/changelog/2026/02/05/retry-events-feature/) · [Carl's event parser](https://github.com/hirecarl/carl/blob/main/packages/slack/src/events.ts)

## Before you open the pilot to the team

- Confirm that the app, workspace, Worker and queues all belong to the intended environment. Keep the revision and the tested model ID in the handover.
- Run the 3 fixture checks and note where replies appeared. Confirm that the test app, not any existing production bot, posted them.
- Give one person ownership of app access, model spend, error monitoring and rollback. Have that person locate the app installation and the test Worker's dashboard before broadening access.
- Check what text can leave Slack and where it goes. Keep channel learning, proactive ideas, schedules and connected tools off or unused until you've decided which one to test next. Add only one at a time so you can tell what changed.
- Plan an exit. To stop the bot receiving Slack events, remove the test app from the workspace. Check the Worker and queues separately so remaining infrastructure and pending work aren't mistaken for part of the Slack uninstall. Treat data cleanup as its own task, rather than assuming uninstall clears every log or charge record. [Carl's uninstall and data notes](https://github.com/hirecarl/carl/blob/main/PRIVACY.md)

Start by identifying the right [Slack bot token](/guides/slack-bot-token). Keep the [Slack app manifest](/guides/slack-app-manifest) for repeatable setup, then use the [bot reply diagnostic](/guides/slack-bot-not-responding) if verification works but your test mention gets no answer.

Before connecting another service, use the [Slack AI bot permissions checklist](/guides/slack-ai-bot-permissions) to compare what the app can do with who can see the reply.

## FAQ

### Can I self-host a Slack AI bot on Cloudflare Workers Free?

Cloudflare offers Queues on Workers Free. That doesn't make model calls free or guarantee your workload fits the plan. Queue operations include reads, writes and deletes, not just 1 operation per Slack mention. Carl's optional coding sandbox requires Workers Paid and Docker during setup. The first threaded reply doesn't require the sandbox or a GitHub App. [Cloudflare's February 2026 Queues announcement](https://developers.cloudflare.com/changelog/post/2026-02-04-queues-free-plan/) · [Carl's coding prerequisites](https://github.com/hirecarl/carl/blob/main/apps/agent/README.md#4-enable-coding-and-analysis-on-workers-paid)

### Can I run a Slack AI bot without a public URL?

Yes. A bot that implements Slack Socket Mode opens an outbound WebSocket connection to receive events and doesn't need a public Slack Request URL. The Carl deployment above uses a public HTTPS Worker endpoint, and the self-host manifest turns Socket Mode off. Changing the Slack toggle doesn't give this deployment a WebSocket listener. [LangBot's Socket Mode example](https://github.com/langbot-app/LangBot/wiki/en-recipes-ollama-slack) · [Carl's self-host manifest](https://github.com/hirecarl/carl/blob/main/apps/agent/slack-manifest.selfhost.json)

### Does self-hosting mean no Slack text goes to an AI provider?

No. In Carl's documented setup, relevant Slack context goes to your configured model provider for inference. Turning off channel learning stops that background feature, not the inference needed to answer a direct question. Review the provider and route you actually selected before moving beyond fake data. If the requirement is local inference, choose and test a setup with a local model. [Carl's privacy notes](https://github.com/hirecarl/carl/blob/main/PRIVACY.md) · [LangBot's local Ollama recipe](https://github.com/langbot-app/LangBot/wiki/en-recipes-ollama-slack)

### Why does Slack verify my URL but Carl doesn't reply?

Verification only proves Slack could reach the endpoint and complete its challenge. Send a new mention with logs open and follow the first-reply flow above. If you see the event but no answer, focus on queue processing, provider settings, budget or Slack posting, not on verifying the same URL again. [Carl's URL verification code](https://github.com/hirecarl/carl/blob/main/apps/agent/src/ingress.ts) · [Cloudflare real-time logs](https://developers.cloudflare.com/workers/observability/logs/real-time-logs/)
