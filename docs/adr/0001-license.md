# 0001: Apache-2.0 license

- Status: Proposed
- Date: 2026-12-02
- Deciders: Ikem (Daniel to confirm)

## Context
Carl's growth plan is GitHub stars, self-hosting and contributors, and the money comes from hosted AI usage, not from license fees. Companies adopt permissive licenses most easily. AGPL stops competitors hosting a closed fork, but many companies ban it and it slows contributions. Most viral open-source agent projects (OpenClaw, Codex CLI, Hermes Agent) use MIT or Apache-2.0.

## Decision
Apache-2.0 for the whole repo.

## Consequences
- Same reach as MIT, plus an explicit patent grant, which enterprise legal teams prefer.
- Anyone can host Carl commercially, including competitors. We accept that: our edge is the hosted product, the brand and speed.
- Contributions are accepted under the same license (inbound = outbound), with a DCO sign-off and no CLA.

## Alternatives considered
- MIT: equally simple, but no patent grant. A fine fallback.
- AGPL-3.0: protects against closed hosted forks, but adds adoption friction we can't afford at launch.
