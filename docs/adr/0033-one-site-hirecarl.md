# 0033: One site: the landing page and the app on hirecarl.com

- Status: Accepted
- Date: 2026-12-08
- Deciders: Carl maintainers
- Supersedes: [0032](0032-hosted-domain-app-hirecarl.md)

## Context

[0032](0032-hosted-domain-app-hirecarl.md) put the hosted app on `app.hirecarl.com` and left the marketing site at `hirecarl.com`, built and deployed from a separate repository. That meant two sites, two deployments and two copies of the header, footer and policy pages. It also meant the web Worker had a second, plainer landing page at `/` that duplicated the marketing page.

## Decision

The web Worker (`apps/web`) serves the whole site on `https://hirecarl.com`:

- `/` is the landing page. Its Add to Slack buttons post to the Sign in with Slack action. After sign-in, the user lands on `/app`, where they add Carl to a workspace and buy credits. A signed-in visitor's Add to Slack links straight to `/app`.
- `/privacy`, `/terms`, `/security` and `/support` are the policy and help pages. Unknown paths return a 404 page.
- `/app` and `/app/usage` are the signed-in dashboard. They keep their own layout and stylesheet.
- The agent Worker still owns `POST /slack/events`, `POST /slack/interactivity` and `/mcp/*`.

The public site and the dashboard are separate React Router layouts, so each loads only its own CSS. The content security policy allows the landing page's fonts (Fontshare, Google Fonts), the live GitHub numbers (`api.github.com`) and `data:` images.

Production configuration:

| Worker | Variable | Value |
| --- | --- | --- |
| `heycarl-web` | `BETTER_AUTH_URL` | `https://hirecarl.com` |
| `carl-agent-hosted` | `CARL_WEB_URL` | `https://hirecarl.com` |
| `carl-agent-hosted` | `CARL_AGENT_URL` | `https://hirecarl.com` |

Slack app settings:

- Redirect URLs: `https://hirecarl.com/api/auth/callback/slack` and `https://hirecarl.com/slack/oauth/callback`
- Event Subscriptions request URL: `https://hirecarl.com/slack/events`
- Interactivity request URL: `https://hirecarl.com/slack/interactivity`

Stripe: the Checkout webhook endpoint is `https://hirecarl.com/webhooks/stripe`.

Until the `hirecarl.com` zone moves into the Carl account, an edge Worker in the zone's account forwards `hirecarl.com` the same way 0032 describes. During the switch, `app.hirecarl.com` keeps forwarding Slack, MCP, Stripe and auth callback paths and redirects every other page to `hirecarl.com`.

## Consequences

- One site, one deployment and one copy of the shared pages.
- The separate marketing repository is retired.
- Marketing changes now go through this repository's checks and review.
- Slack, GitHub and Stripe URLs must be updated once, from `app.hirecarl.com` to `hirecarl.com`.

## Alternatives considered

- Keep two sites (0032): duplicated pages and two deployments for one product.
- Serve the app under a path on the marketing site's host: the marketing site is static and cannot run the control plane.
