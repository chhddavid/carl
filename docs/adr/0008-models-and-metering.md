# 0008: Vercel AI SDK, BYOK and hosted keys, metering per call

- Status: Proposed; amended by [0018](0018-paid-before-use.md) (hosted billing) and [0020](0020-proven-libraries.md)
- Date: 2026-12-02

## Context
The business model is free self-hosting with the team's own key (BYOK), and a hosted version billed at model cost plus a published fee. The AI SDK (v7, Dec 2026) runs on Workers, supports tool calling and MCP, and is the basis of the Agents SDK. It reports token usage per call.

## Decision
- Use the AI SDK v7 for all model calls, pinned to a minor version.
- Providers: Anthropic, OpenAI, Google and OpenRouter, plus Workers AI through `agents/models/ai-sdk`.
- Admins pick a default model in App Home (ADR 0013). It is stored per workspace in `WorkspaceAgent` and overrides `MODEL_PROVIDER`/`MODEL_ID`. The choices are priced models from a provider `apps/agent` serves (Anthropic, OpenRouter) that has a key; hosted leaves out free models. A choice whose key is later removed falls back to configuration. A cheaper "fast" model for routing, titles and summaries is not built yet.
- Keys:
  - **BYOK.** Self-host admins can save an Anthropic or OpenRouter key in App Home. It is sealed in `WorkspaceAgent` with the MCP credential scheme (HKDF from `MCP_TOKEN_ENCRYPTION_KEY`, AES-GCM, AAD of workspace and `model-key:<provider>`) and wins over the environment key. Only thread wiring receives it; Home and every other path see "Saved in Slack", "From environment" or "Not set". Keys are format-checked, not tested against the provider (follow-up). Environment keys still work without App Home.
  - **Hosted.** Our keys are routed through Cloudflare AI Gateway, for logs and caching.
- **Metering.** Every model call, sandbox session and paid tool call writes a ledger row with the price-table version, cost in micro-USD, and the task ID. Self-host keeps it in `WorkspaceAgent`. Hosted keeps it in the D1 org ledger (ADR 0018), with a copy in `WorkspaceAgent` for member limits and reports.
  - Before each task, we reserve a maximum spend. The reservation settles to actual spend afterwards (ADR 0011).
  - The price table is versioned in the repo and updated by PR.
- **Hosted billing.** Prepaid balance in USD, deducted at cost plus a published fee (10% or 20%, to be decided). Stripe top-ups land in v0.2 and are bought on our website, never inside Slack.

## Consequences
- Model-agnostic from day 1. That is a selling point against Claude Tag, which is Anthropic-only.
- Our own metering is the source of truth for billing, so it needs tests. Provider invoices are reconciled weekly.

## Alternatives considered
- Calling provider SDKs directly: more code per provider, and no unified tool calling.
- OpenRouter only: simple, but it adds a 5.5% fee on hosted usage and a second vendor.
