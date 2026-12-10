# 0001: FSL-1.1-ALv2 license

- Status: Accepted
- Date: 2026-12-09
- Deciders: Daniel

## Context
Carl's growth plan is GitHub stars, self-hosting and contributors, and the money comes from hosted AI usage, not from license fees. Self-hosting must stay free. Apache-2.0 (our first choice, proposed 2026-12-02) also lets anyone resell a hosted Carl, including competitors.

## Decision
Functional Source License, Version 1.1, Apache 2.0 Future License (FSL-1.1-ALv2) for the whole repo, licensor David Ch. Each version converts to Apache-2.0 two years after its release. Commits made before this change stay under Apache-2.0.

## Consequences
- Reason: stops others reselling hosted Carl while self-host stays free.
- Anyone can read, fork, modify and self-host Carl for any permitted purpose, including internal use.
- Offering a competing hosted product or service is not a permitted purpose until the two-year conversion to Apache-2.0.
- Contributions are accepted under the same license (inbound = outbound), with a DCO sign-off and no CLA.

## Alternatives considered
- Apache-2.0: maximum reach and patent grant, but anyone can host Carl commercially.
- AGPL-3.0: protects against closed hosted forks, but many companies ban it and it slows contributions.
- MIT: equally simple, but no patent grant and no protection against resale.
