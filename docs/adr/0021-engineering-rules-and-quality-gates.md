# 0021: Engineering rules, enforced by tooling

- Status: Proposed
- Date: 2026-12-02
- Deciders: Maintainers
- Amends: [0003](0003-repo-layout-and-tooling.md) (Biome replaced by ESLint and Prettier)

## Context
The repo goes public at launch, and the code will be judged line by line. Rules that live only in a document drift. Rules that fail CI do not.

## Decision
One command, `pnpm check`, runs every gate. CI runs it on every pull request, plus `wrangler deploy --dry-run` for each app.

| Rule | Enforced by |
|---|---|
| TypeScript strict, plus `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `noImplicitOverride` | `tsc --noEmit` per package |
| No `any`; no unsafe assignments, calls, member access or returns; no non-null assertions | typescript-eslint `strict-type-checked`, as errors |
| No type assertions (`as`) outside tests; narrow `unknown` with zod or type guards | `consistent-type-assertions` with `assertionStyle: "never"` |
| `import type` for types; no `import("…")` type annotations | `consistent-type-imports` with `disallowTypeAnnotations: true` |
| All imports at the top; no dynamic `import()` unless an ADR justifies it | `import-x/first`, `no-restricted-syntax` on `ImportExpression` |
| Formatting | Prettier, checked in CI |
| No duplicated code | jscpd over `src/`, failing on any clone above a small token threshold |
| No unused files, exports or dependencies | knip |
| Package boundaries and no cycles (ADR 0015) | dependency-cruiser |
| 90% coverage on `metering` and `billing` | Vitest coverage thresholds |

Practices that review enforces:
- Small single-purpose modules; no god files.
- Pure functions in `core` and `metering`.
- Dependency injection through interfaces, wired only at composition roots (ADR 0016).
- Typed errors (`CarlError` subclasses with a `code`); exceptions are never swallowed.
- Structured JSON logs through one logger with a redaction helper. Message text, prompts, keys and tokens are never logged (ADR 0009); a test proves the redaction.
- Money as integer micro-USD (ADR 0018).
- Every external input (env, webhooks, Slack payloads, model tool arguments, API responses) is `unknown` until zod parses it.
- Tests: Vitest everywhere; `@cloudflare/vitest-pool-workers` for Worker, Durable Object and D1 integration tests; property tests (fast-check) for the "balance never goes negative" invariant; a tenant-isolation test.

Git: a branch per milestone, Conventional Commits, small reviewable commits, a pull request into `main`. No attribution trailers. Secrets live in `.dev.vars` (git-ignored), with `.dev.vars.example` listing names only.

## Consequences
- Contributors get fast, objective feedback, and reviewers can focus on design.
- Strict typing at boundaries costs more code up front (zod schemas for every payload), which we accept.
- TypeScript is pinned to 6.0 until typescript-eslint supports 7.0.

## Alternatives considered
- Biome (ADR 0003): faster, but no type-aware rules such as `no-unsafe-*` or `strict-type-checked`, which are the rules we care most about.
- Rules in CONTRIBUTING.md only: they drift.
