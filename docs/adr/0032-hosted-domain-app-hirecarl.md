# 0032: Serve hosted Carl on app.hirecarl.com

- Status: Superseded by [0033](0033-one-site-hirecarl.md)
- Date: 2026-12-08
- Deciders: Carl maintainers

## Context

Hosted Carl runs as two Workers, `heycarl-web` (control plane) and `carl-agent-hosted` (Slack ingress and agent), in one Cloudflare account. The `hirecarl.com` zone lives in a different Cloudflare account, and the apex serves the marketing site from Cloudflare Pages. A Workers custom domain or route can only attach to a zone in the same account as the Worker.

Every public URL in the code comes from configuration, so no code change is needed to move domains:

- `BETTER_AUTH_URL` on the web Worker sets Sign in with Slack, Add to Slack and GitHub redirect URIs, cookie scope, trusted origins and Stripe Checkout success and cancel URLs.
- `CARL_WEB_URL` on the agent Worker sets the top-up link in Slack.
- `CARL_AGENT_URL` on the agent Worker sets MCP OAuth callback URLs.

## Decision

Serve the hosted app on `https://app.hirecarl.com` through a small edge Worker in the account that owns the zone. It is bound as a Workers custom domain and forwards each request unchanged:

- `POST /slack/events`, `POST /slack/interactivity` and `/mcp/*` go to the agent Worker.
- Everything else goes to the web Worker.

The edge Worker passes the body and headers through, so Slack and Stripe signatures still verify. It rewrites absolute `Location` headers that point at a `workers.dev` origin.

Production configuration:

| Worker | Variable | Value |
| --- | --- | --- |
| `heycarl-web` | `BETTER_AUTH_URL` | `https://app.hirecarl.com` |
| `carl-agent-hosted` | `CARL_WEB_URL` | `https://app.hirecarl.com` |
| `carl-agent-hosted` | `CARL_AGENT_URL` | `https://app.hirecarl.com` |

Slack app settings:

- Redirect URLs: `https://app.hirecarl.com/api/auth/callback/slack` and `https://app.hirecarl.com/slack/oauth/callback`
- Event Subscriptions request URL: `https://app.hirecarl.com/slack/events`
- Interactivity request URL: `https://app.hirecarl.com/slack/interactivity`
- Public distribution: on

Stripe: the Checkout webhook endpoint is `https://app.hirecarl.com/webhooks/stripe`.

## Consequences

- One hostname for users, Slack and Stripe, with the marketing site untouched on the apex.
- Each request takes one extra Worker hop.
- The `workers.dev` hostnames must stay enabled, because the edge Worker forwards to them.

## Alternatives considered

- Move the zone into the Carl account: cleanest, but it moves the marketing site and its Pages project too.
- Redeploy the Carl Workers in the zone account: needs new D1, queues, Durable Objects and every secret, and loses existing data.
- A CNAME to `workers.dev`: Cloudflare does not serve a Worker on a foreign hostname that way.
