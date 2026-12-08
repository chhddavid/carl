# 0016: CARL_MODE picks implementations at composition roots

- Status: Proposed
- Date: 2026-12-02
- Deciders: Ikem
- Supersedes: [0014](0014-hosted-and-self-host.md)

## Context
ADR 0014 chose one codebase for hosted and self-hosted, toggled by `CARL_MODE`. It left open where the toggle is read. If every module checks the mode, hosted-only behaviour spreads through the code, self-hosters ship code paths they never run, and tests must cover both branches everywhere. ADR 0018 also removes the free starter credits that 0014 listed.

## Decision
- One codebase. `CARL_MODE` is `selfhost` (the default) or `hosted`.
- `CARL_MODE` is read **only in each app's composition root**, the entrypoint that wires dependencies. It selects implementations of interfaces defined in `@carl/core`:

  | Interface | `selfhost` | `hosted` |
  |---|---|---|
  | `BillingGate` | monthly cap and per-member limits only | prepaid balance per org, plus per-member limits (ADR 0018) |
  | `ModelKeyProvider` | the team's own key (BYOK) | our keys, through AI Gateway |
  | `Telemetry` | no-op, unless the operator opts in | aggregate usage metrics, no content |

- No `if (mode === "hosted")` anywhere else. A lint rule and code review enforce this; packages receive interfaces, never the mode.
- `apps/web` exists only for hosted. Self-hosters deploy `apps/agent` alone.
- Self-hosters get every agent feature, with nothing locked. The hosted Slack app is our distributed app; self-hosters create their own from `apps/agent/slack-manifest.json`.
- Releases are tagged and changelogged, and hosted runs the same tags.

### Deploy to Cloudflare button
The button clones a public repo and builds it with Workers Builds. A monorepo subdirectory must be fully self-contained, so `workspace:*` dependencies on sibling packages do not resolve (verified 2026-12-02, see Sources). We will add a CI job that bundles `apps/agent` and its packages into a self-contained template (one `package.json` with only npm dependencies, the wrangler config, `.dev.vars.example`, the Slack manifest and the D1 migrations) and pushes it to a separate public repo, `Shipper-dot-now/carl-deploy`, on each release. The button points there. The job is not part of milestone 1.

## Consequences
- Hosted-only code is isolated in implementations that self-hosters never wire.
- Each implementation is unit-tested on its own, and the mode switch is tested once per app.
- The deploy template is a build artifact. It must be tested in CI by a dry-run deploy, or it will drift.

## Alternatives considered
- Mode checks inside modules: simple at first, then everywhere.
- Separate hosted and self-host codebases: diverges, and costs trust (Cal.com).

## Sources
- https://developers.cloudflare.com/workers/platform/deploy-buttons/
