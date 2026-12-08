# 0003: One TypeScript Worker package, pnpm, Biome, Vitest

- Status: Superseded by [0015](0015-monorepo-shared-packages.md) and [0021](0021-engineering-rules-and-quality-gates.md)
- Date: 2026-12-02

## Context
The Deploy to Cloudflare button needs a public repo whose deploy target is self-contained, and it does not handle monorepo workspaces well. Contributors expect a quick start: clone, install, test.

## Decision
- One deployable Worker at the repo root. Code is organised by module under `src/`:
  - `core/`: the agent loop, tools, policy and metering. Platform-agnostic.
  - `adapters/slack/`, plus `adapters/teams/` in v0.2.
  - `integrations/`: MCP and GitHub.
  - `sandbox/`
  - `storage/`
  - `billing/`
- The sandbox container image lives in `container/` (Dockerfile).
- TypeScript strict, ES modules, Node compatibility flag on.
- pnpm. Biome for linting and formatting (one tool, fast).
- Vitest with `@cloudflare/vitest-pool-workers`, so integration tests run on the real Workers runtime.
- GitHub Actions on every PR: typecheck, lint, unit and integration tests, and `wrangler deploy --dry-run`.
- Conventional Commits, Changesets for the CHANGELOG, and SemVer from v0.1.0.

## Consequences
- One package keeps the Deploy button and onboarding trivial.
- `core/` must never import from `adapters/`. A Biome or dependency-cruiser rule enforces this.
- If the codebase grows past one Worker, we split later with an ADR.

## Alternatives considered
- A pnpm monorepo (core, slack, teams packages): cleaner boundaries, but breaks the Deploy button.
- ESLint plus Prettier: more config for no gain here.
