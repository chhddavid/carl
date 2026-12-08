# 0022: Hosted Slack installs, tenant resolution and platform model keys

- Status: Proposed
- Date: 2026-12-03
- Deciders: Maintainers
- Builds on: [0016](0016-carl-mode-composition-roots.md), [0017](0017-hosted-shared-multi-tenant.md), [0018](0018-paid-before-use.md), [0019](0019-web-control-plane-and-auth.md)

## Context
Self-host runs one Slack workspace with one `SLACK_BOT_TOKEN`. Hosted runs one shared deployment for every customer (ADR 0017), so each event must resolve its own workspace, bot token, org and balance. ADRs 0016, 0018 and 0019 say what hosted mode does. They leave open where Add to Slack runs, how bot tokens are stored, how `apps/agent` finds the paying org, and what happens to a workspace that has no positive balance.

## Decision

### Add to Slack runs in `apps/web`
- The install must link a workspace to the signed-in user's org, and only `apps/web` has that session. So `apps/web` runs the Slack OAuth v2 install: `GET /slack/install` redirects to `https://slack.com/oauth/v2/authorize` with the bot scopes from `apps/agent/slack-manifest.json`, and `GET /slack/oauth/callback` exchanges the code with `oauth.v2.access` (`slack-web-api-client`).
- CSRF: `/slack/install` sets a random state in a short-lived `HttpOnly`, `Secure`, `SameSite=Lax` cookie. The callback requires the same state and the same signed-in session, and only an org owner or admin can link a workspace.
- A workspace already linked to a different org is refused, never silently moved, because moving it would change who pays.
- Enterprise Grid org-wide installs are not supported in v0.1 (`org_deploy_enabled: false`).
- The same Slack app serves Sign in with Slack and Add to Slack, so it lists two redirect URLs: `/api/auth/callback/slack` and `/slack/oauth/callback`.

### Bot tokens are encrypted at rest
- `slack_installations` stores `team_id` (unique), `org_id`, `bot_user_id`, the encrypted bot token, the installing user and the install time.
- Tokens are sealed with AES-256-GCM through WebCrypto. Each token has a random 96-bit IV, and the Slack team ID is the additional authenticated data, so a ciphertext copied to another team's row fails to decrypt. The stored value has a key-version prefix (`v1.`) so the key can be rotated.
- The key is a 32-byte secret, `SLACK_TOKEN_ENCRYPTION_KEY` (base64), shared by both Workers. It never appears in logs or the database.
- The sealing code and the D1 installation store live in `packages/slack`, so both apps use one implementation.

### Tenant resolution in `apps/agent`
- In hosted mode, `apps/agent` binds the same D1 database as `apps/web`. The composition root wires a `TokenProvider` that looks up and decrypts the token for the event's `team_id`, and a `HostedBillingGate` for the org linked to that team.
- An event from a team with no installation is acknowledged and dropped with a log line. Carl has no token to reply with.
- `app_uninstalled` and `tokens_revoked` delete the team's installation row, which also deletes its token. Ledger rows are never touched.
- Every installation and ledger query is keyed by `team_id` or `org_id`. A tenant-isolation test covers tokens and ledgers across two workspaces in two orgs.

### Positive balance before any work
- The hosted `BillingGate` reserves at least 1 micro-USD, even for a model whose price is zero. Because of the `CHECK (available_micro_usd >= 0)` constraint, a workspace with a zero balance cannot reserve anything, so it gets the "out of credits" reply and no model call is made.
- `InsufficientFundsError` crosses the `WorkspaceAgent` RPC boundary as a result value, like `SpendLimitError` already does, because Durable Object RPC does not keep custom error classes.
- Per-member spend limits on top of the balance (ADR 0011) arrive with the spend-limit work and are not part of this ADR.

### Platform model keys
- The hosted `ModelKeyProvider` uses our provider keys from Worker secrets and never a workspace's own key. When `AI_GATEWAY_BASE_URL` is set, calls go through Cloudflare AI Gateway (`<base>/anthropic`, `<base>/openrouter`). Production sets it. Local development may leave it empty.
- Hosted mode only runs models that have a price-table entry. The existing price quote already refuses a model without a price.

### Configuration
`parseAgentEnv` returns a union discriminated by `CARL_MODE`. Self-host still requires `SLACK_BOT_TOKEN`. Hosted requires `SLACK_TOKEN_ENCRYPTION_KEY`, `CARL_FEE_BPS` and the `DB` binding, and rejects `SLACK_BOT_TOKEN` so a single-workspace token cannot leak into the shared deployment. `CARL_MODE` is still read only in `apps/agent/src/wiring`.

## Consequences
- Both Workers must share one D1 database and one token-encryption key. Local development points both `wrangler dev` processes at one persisted state directory.
- A leaked database dump does not expose bot tokens without the Worker secret.
- Rotating the encryption key needs a re-encryption job. The version prefix makes one possible, but none is built yet.
- A workspace that hits zero balance mid-thread gets a clean reply and no partial model call.

## Alternatives considered
- Add to Slack handled by `apps/agent`: the agent has no user session, so it could not tell which org is paying without a second linking step.
- Plain-text tokens in D1: one leaked backup would expose every customer workspace.
- Tokens in Workers KV, or in each `WorkspaceAgent`'s storage: they would still need encryption, and `apps/web` writes the install, so a second store adds a cross-Worker write for no gain.
- A per-workspace balance check without the 1 micro-USD minimum: free models would run on a zero balance, which breaks ADR 0018.

## Sources
- https://docs.slack.dev/authentication/installing-with-oauth
- https://docs.slack.dev/reference/methods/oauth.v2.access
- https://docs.slack.dev/reference/events/app_uninstalled ; https://docs.slack.dev/reference/events/tokens_revoked
- https://developers.cloudflare.com/workers/runtime-apis/web-crypto/
- https://developers.cloudflare.com/ai-gateway/usage/providers/anthropic/
