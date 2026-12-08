# 0014: One codebase for hosted and self-hosted

- Status: Superseded by [0016](0016-carl-mode-composition-roots.md)
- Date: 2026-12-02

## Context
We want maximum goodwill from self-hosters (stars, contributors) and revenue from hosted users. Diverging codebases, Cal.com-style, cost trust and maintenance.

## Decision
- One codebase. `CARL_MODE=selfhost | hosted` toggles only:
  - billing: ledger enforcement against a prepaid balance, versus caps only
  - starter credits
  - our model keys, versus BYOK only
  - telemetry: hosted keeps aggregate usage metrics; self-host has no telemetry unless opted in
- Self-hosters get every feature, with nothing locked.
- The hosted Slack app is our distributed app (Add to Slack). Self-hosters create their own Slack app from `manifest.json` in about 2 minutes.
- Releases are tagged and changelogged. Hosted runs the same tags.

## Consequences
- The "open source and free" promise is credible.
- Hosted must win on convenience alone: no setup, no keys, Teams and Marketplace listings, and support.

## Alternatives considered
- Open core with a closed enterprise directory: possible later for SSO and audit logs. It would need an ADR and Daniel's call.
