# 0010: Explicit memory facts, no conversation logs

- Status: Partly superseded by [0029](0029-channel-knowledge-and-proactive-ideas.md)
- Date: 2026-12-02

## Context
Users praise a "company brain" and complain when Carl forgets, or when context leaks across channels. Zero-copy rules out storing conversations (ADR 0009).

## Decision
- Memory is a list of **facts**: short text, a scope (workspace, a channel, or one person), its author, its source, and a creation time.
- Facts are created when a user says "remember …", or when Carl proposes "Should I remember that …?" and the user confirms. Nothing is saved silently.
- Retrieval in v0.1: all workspace facts, plus the current channel's and user's facts, are injected into the prompt, up to a token budget. Above the budget, keyword ranking selects the facts.
- Vectorize-based semantic search comes once a workspace has more than about 200 facts, behind the same interface.
- Users can list, edit and delete memories in App Home or with `/carl memory`. Channel facts never appear in other channels.
- Skills (reusable how-tos, for example "how we do the weekly report") are facts of type `procedure`. They follow the same rules.

## Consequences
- Memory is transparent and auditable, and fits the zero-copy rule.
- Carl learns more slowly than a system that silently logs everything. The confirm prompt partly offsets this.

## Alternatives considered
- Automatic memory extraction from every conversation: privacy risk, and opaque to users.
