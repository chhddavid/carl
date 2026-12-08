# Set up Carl on your own Cloudflare account

Carl is an open-source AI coworker for Slack (Apache 2.0). Code: https://github.com/chhddavid/carl

These steps are for an AI agent or a person setting Carl up. The full guide, kept up to date with the code, is https://github.com/chhddavid/carl/blob/main/apps/agent/README.md. If anything here disagrees with it, follow that guide.

## What you need

- A Slack workspace where you can install apps
- A Cloudflare account with Workers
- An Anthropic API key, or an OpenRouter API key

## Steps

1. Create the Slack app. In https://api.slack.com/apps choose Create New App, then From a manifest, and paste `apps/agent/slack-manifest.selfhost.json` from the repo. Install it, then copy the signing secret and the Bot User OAuth Token.
2. Deploy the Worker with the button: https://deploy.workers.cloudflare.com/?url=https://github.com/chhddavid/carl
   Enter `SLACK_SIGNING_SECRET`, `SLACK_BOT_TOKEN` and `ANTHROPIC_API_KEY` when asked.
3. Open `https://<your-worker>.workers.dev/setup` and replace the Slack app manifest with the prefilled one. Verify the Events API URL in Slack and save.
4. Invite `@Carl` to a channel and mention him. He replies in the thread.
5. Optional: enable coding (Workers Paid and Docker) with `pnpm deploy:sandbox`, then create the private GitHub App from `/setup`. Carl then opens pull requests on a new branch. He can never merge or push to your default branch.
6. Optional: set `MONTHLY_CAP_USD` and `DEFAULT_MEMBER_LIMIT_USD` to cap spend.

Ask the person before you create accounts, paste secrets or pay for anything.
