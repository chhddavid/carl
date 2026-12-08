<div align="center">
  <img src="apps/web/public/assets/brand/apple-touch-icon-v1.png" alt="Illustrated portrait of Carl" width="128" height="128" />
  <h1>Carl</h1>
  <p><strong>The open-source alternative to <a href="https://viktor.com">Viktor</a> (viktor.com)</strong></p>
  <p>An AI coworker that lives in your Slack.</p>
  <p>
    <a href="https://hirecarl.com">Hosted: hirecarl.com</a> ·
    <a href="#carl-vs-viktor">Carl vs Viktor</a> ·
    <a href="#quick-start">Quick start</a> ·
    <a href="#contribute">Contribute</a> ·
    <a href="docs/SCOPE.md">v0.1 scope</a>
  </p>
</div>

## Why Carl

- **Open source.** Apache 2.0. Read the code, change it, run it yourself.
- **Self-host for free.** Deploy to your own Cloudflare account and pay only for what you use.
- **Predictable cost.** Bring your own AI key, or use the hosted version with managed AI billed at cost plus 20%.

## Carl vs Viktor

Viktor facts come from viktor.com as of December 2026. "Not public" means the site does not say.

| | Carl | Viktor |
| --- | --- | --- |
| Source code | Open source, Apache 2.0 | Not public |
| Self-hosting | Yes, on Cloudflare | Not public |
| Bring your own AI key | Yes | Not public |
| Managed AI pricing | At cost plus 20% | Credit plans, listed on viktor.com/pricing |
| Where it lives | Slack | Slack, Microsoft Teams, web app |
| Integrations | MCP connections, such as Linear and Tavily | 9,800+ tools, per viktor.com |
| Writes code and opens pull requests | Yes, with the coding add-on | Yes |
| Scheduled and recurring tasks | Yes | Yes |
| Maturity | Pre-release | Production |

## Quick start

- **Hosted:** add Carl to Slack at [hirecarl.com](https://hirecarl.com).
- **Self-host:** follow the [agent setup guide](apps/agent/README.md), or use the deploy button under [Set up Carl](#set-up-carl).

## What Carl does

Mention `@Carl` in a Slack thread to ask a question or catch up on the conversation. Carl replies in the same thread.

You can also [schedule a reminder or recurring task](apps/agent/README.md#scheduled-tasks).

> Carl is in pre-release.

## Try it

<!-- Placeholder: replace the line below with the demo GIF. -->

_Demo GIF: not recorded yet._

These are the five [launch-day jobs](docs/SCOPE.md#launch-day-jobs). Replace the parts in `<angle brackets>`. "Coming soon" means that part does not work yet.

**1. Fix a bug.** Needs the [coding add-on](apps/agent/README.md#4-enable-coding-on-workers-paid) (Workers Paid, GitHub App).

```text
@Carl fix this bug: https://github.com/<owner>/<repo>/issues/<number>
```

Carl makes the change on a new branch, opens a pull request, and posts the link and test result in the thread.

**2. Weekly pulse. Coming soon:** Stripe and GitHub data, and the chart.

```text
@Carl what happened this week? Pull from Stripe, Linear and GitHub and add a chart.
```

Today, with a [Linear connection](apps/agent/README.md#connect-linear-tavily-or-another-mcp-server), you can ask for a text summary: `@Carl what happened in Linear this week?`

**3. Scheduled post.**

```text
@Carl every Monday at 9, post a reminder to share last week's wins and this week's priorities
```

Reply `confirm` in the thread to create it. Scheduled tasks can also read your connected tools, for reports built from live data.

**4. Notes to action items.** Needs no integrations.

```text
@Carl turn these notes into action items with an owner and due date for each:
<paste your notes>
```

**5. Research with a table.**

```text
@Carl use tavily to research <topic> and give me a table with sources, attached as a CSV
```

Needs a [Tavily connection](apps/agent/README.md#connect-linear-tavily-or-another-mcp-server) with your own API key. Carl searches the web, answers with source links, and attaches the table as a CSV file.

## Set up Carl

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/chhddavid/carl)

- **Self-host on Cloudflare.** Use your own model key. Follow the [agent setup guide](apps/agent/README.md) to create your Slack app, deploy Carl, and optionally enable coding.
- **Develop the hosted version.** Run the [web control plane](apps/web/README.md) alongside the [Slack agent](apps/agent/README.md) to work on sign-in, prepaid credits, or usage history.

Slack workspace admins can also connect Linear or Tavily for read-only requests. [Set up MCP connections](apps/agent/README.md#connect-linear-tavily-or-another-mcp-server).

## Contribute

You'll need Node 22.22 or newer and pnpm. Run `corepack enable` if pnpm is unavailable. Sandbox development also needs Docker.

```bash
pnpm install
pnpm check        # format, typecheck, lint, tests, jscpd, knip, dependency-cruiser
```

See the [contribution guide](CONTRIBUTING.md) for pull requests and the [architecture decisions](docs/adr/README.md) for how the project is built. Participation is covered by the [code of conduct](CODE_OF_CONDUCT.md). Use the [security policy](SECURITY.md) to report vulnerabilities privately.

### Repository layout

| Path                                    | What it contains                                                        |
| --------------------------------------- | ----------------------------------------------------------------------- |
| `apps/agent`                            | Slack events, task queue, and Cloudflare Durable Objects                |
| `apps/web`                              | Hosted sign-in, credit purchases, workspace installs, and usage history |
| `packages/core`, `packages/slack`       | Agent loop, domain interfaces, and Slack adapter                        |
| `packages/billing`, `packages/metering` | Prepaid credits, spend limits, prices, and the usage ledger             |
| `packages/db`, `packages/config`        | D1 schema and migrations, plus environment validation                   |
| `packages/testing`                      | Shared fixtures and fakes                                               |

## License

[Apache-2.0](LICENSE)
