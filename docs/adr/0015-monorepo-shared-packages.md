# 0015: Monorepo with shared packages

- Status: Proposed
- Date: 2026-12-02
- Deciders: Maintainers
- Supersedes: [0003](0003-repo-layout-and-tooling.md)

## Context
ADR 0003 put everything in one Worker package so the Deploy to Cloudflare button would work. Since then the product grew a second deployable: a hosted-only control plane for sign-up and billing (ADR 0019). Two apps that share the agent loop, metering and the database schema need shared code, and the rule "no function exists twice" cannot hold with copy-paste between apps.

The Deploy button still needs a self-contained project. ADR 0016 solves that with a bundled template, so the button no longer dictates the source layout.

## Decision
A pnpm workspace with Turborepo. Apps import shared code from internal packages, consumed as TypeScript source (no build step, no publishing).

```
apps/
  agent/     Slack ingress Worker, Queue consumer, WorkspaceAgent and ThreadAgent DOs, sandbox. Deployable alone (self-host).
  web/       Hosted-only control plane: sign-up, sign-in, billing, Slack install linking, usage view.
packages/
  core/          agent loop, tool registry, policy engine, domain types and interfaces. Platform-agnostic.
  slack/         Slack adapter implementing core's ChatPlatform
  integrations/  MCP connections, GitHub App
  sandbox/       Cloudflare Sandbox wrapper and sandbox tools
  metering/      price table, usage ledger, reservations, spend limits, usage reports
  billing/       BillingGate interface implementations: self-host (caps only) and hosted (prepaid balance, Stripe)
  db/            Drizzle schema and migrations for D1
  config/        zod env schemas, CARL_MODE, shared constants
  testing/       shared fakes and fixtures
  tsconfig/      shared tsconfig bases
```

Packages are created when their first code lands, so the tree never holds empty placeholders. Milestone 1 creates `core`, `slack`, `metering`, `billing`, `db`, `config`, `testing` and `tsconfig`.

Boundaries, enforced by dependency-cruiser in CI (ADR 0021):
- Apps import only from packages. Packages never import from apps.
- `core` imports no other Carl package, so no Slack, Teams, sandbox or billing implementation can leak into it.
- No dependency cycles.

The rest of ADR 0003 still holds: TypeScript strict, ES modules, the Node compatibility flag, Vitest with `@cloudflare/vitest-pool-workers`, Conventional Commits, Changesets and SemVer. Biome is replaced by ESLint and Prettier (ADR 0021).

## Consequences
- Each concern has one home, and a reviewer can read a package in isolation.
- Self-hosters still deploy one Worker (`apps/agent`), through the bundled template.
- A contributor runs one command (`pnpm check`) for the whole repo.
- The Deploy button can no longer point at this repo directly. We accept a CI job that publishes a bundled copy (ADR 0016).

## Alternatives considered
- One Worker package (ADR 0003): keeps the Deploy button trivial, but forces the hosted control plane into the self-host Worker, or duplicates code.
- Published npm packages: versioning overhead with no outside consumers.
- Nx: more machinery than Turborepo for the same task caching.
