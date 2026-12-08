# 0002: Run everything on Cloudflare Workers

- Status: Proposed
- Date: 2026-12-02

## Context
Mission rule: the product must cost close to $0 a month and run for a year untouched, and self-hosting must take one click. Cloudflare offers serverless compute, queues, SQLite (D1 and Durable Objects), object storage, cron, containers and a Deploy button on one account.

## Decision
All runtime code runs on Cloudflare Workers. We use Durable Objects (through the Agents SDK), Queues, D1 for global indexes, R2 for files, and Cloudflare Sandbox for code execution.

Plans:
- **Without the sandbox, Carl runs on Workers Free**, within these limits: 10 ms CPU per invocation, 100k requests a day, Queues at 10k ops a day, and SQLite Durable Objects.
- **The sandbox needs Workers Paid** ($5 a month, including 375 vCPU-min and 25 GiB-h of memory). The hosted version runs on Paid.

## Consequences
- The hosted version costs $5 a month plus usage. Self-hosters can run the chat-only mode for $0.
- The 10 ms CPU limit on Free means heavy parsing must stay out of request handlers. Model calls are I/O, not CPU.
- We are locked to Cloudflare. We accept that: deploying to a single provider is our differentiator.

## Alternatives considered
- Vercel plus a managed Postgres: no free containers, and more moving parts.
- Docker on a VPS: what every competitor does, and the setup friction we exist to remove.
