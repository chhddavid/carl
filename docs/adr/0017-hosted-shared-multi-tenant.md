# 0017: Hosted runs as one shared multi-tenant deployment

- Status: Proposed
- Date: 2026-12-02
- Deciders: Maintainers

## Context
The hosted version could run one shared deployment for every customer, or one deployment per customer. ADR 0004 already gives each Slack workspace its own `WorkspaceAgent` Durable Object, with its own SQLite, and each thread its own `ThreadAgent`. Tenant data is physically separated without separate deployments.

## Decision
- Hosted is **one shared deployment** of `apps/agent` and `apps/web`, serving every customer.
- Isolation comes from one `WorkspaceAgent` per Slack workspace (ADR 0004). Global tables in D1 (orgs, installations, balances, ledger) are always queried by `org_id` or `team_id`, and a tenant-isolation test in CI proves one org's operations never touch another's rows.
- **Provisioning** at sign-up means creating database rows and external records: the org, the Stripe customer, the first credit purchase, and the Slack installation linked to the org. It never creates infrastructure.
- **Future option for enterprise isolation:** Workers for Platforms. A dispatch namespace can hold one user Worker per customer, routed by a dispatch Worker, with per-customer limits. We would adopt it only for customers who contract for dedicated isolation, through a new ADR.

## Consequences
- Sign-up is instant and costs nothing to provision.
- One deploy updates every customer, so a bad release reaches everyone. Mitigation: CI gates, gradual deployments, and fast rollback.
- A noisy tenant shares account-level limits (Queues throughput, sandbox concurrency) with everyone. Per-org spend limits and per-workspace queue fairness are the guard.

## Alternatives considered
- A deployment per customer: strongest isolation, but slow sign-up, more operations, and every release must roll out N times.
- Workers for Platforms from day 1: the right tool for per-customer code, but it adds a paid product and a dispatch layer we do not need yet.
