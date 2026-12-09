# Carl launch drill #232

Audited 2026-12-09. Landing and search canonical host is `https://hirecarl.com`. Hosted app is `https://app.hirecarl.com`. This is a review branch, not a deployment. **Done (PR)** means implemented here, not live.

## Foundation

| Item | Status | Evidence or blocker |
| --- | --- | --- |
| Cloudflare DNS and www redirect | Was already fine | Active Cloudflare zone. `www` returns 301 to the apex and preserves the path. Both public hosts serve the marketing shell, with its canonical tags pointing to the apex. No broad app-host redirect was made because the app needs its own host and edge and auth configuration is outside this PR. |
| Repository and deploy path | Done / blocked | `hirecarl/carl` is public by design in the current setup, contrary to the private-repo checklist item. Do not change visibility as part of this drill. `.github/workflows/deploy.yml` deploys the CI-passed main commit, web then agent, via `scripts/deploy-hosted.mjs`, when the repository secrets are present. The separate public edge Worker is outside this repo. No merge or deploy. |
| Privacy, terms and contact | Was already fine / done (PR) / blocked | Both policies exist with the operator and Dubai business address. The legal-name constant now uses the exact `CHGROUP - FZCO` spelling. The site exposes `dev@shipper.now`. Cloudflare Email Routing is enabled on hirecarl.com, but that does not verify the shipper.now mailbox or forwarding rule. No test email was sent. |
| Favicon, share image and 404s | Was already fine / done (PR) | Favicon served over HTTPS. The 1200 x 630 live OG graphic was opened and visually checked: branded pixel-art Carl, readable text, no clipping. Pages already declare `summary_large_image`. Favicon, OG and other site asset URLs are now versioned. Unknown paths return a real 404 on both hosts. |
| Phone and desktop | Done / blocked | Captured both hosts at 390 x 844 and 1440 x 1000. Visually checked hero and CTA spacing and no horizontal overflow or page exceptions. App-host screenshots are signed out. The authenticated dashboard and Stripe screens were not opened live. |

## Search

| Item | Status | Evidence or blocker |
| --- | --- | --- |
| Raw HTML and technical SEO | Was already fine / done (PR) | Home, privacy, terms, security and support have distinct titles, substantive server-rendered text, apex canonicals and no client-side noindex. The PR adds the five public URLs to `sitemap.xml`, advertises it in robots.txt and versions static asset URLs. Sitemap returned 404 live before this PR. No llms.txt added. |
| Google Search Console | Blocked | `lc-gsc-index` is pinned to the existing legitcheck.app dashboard property and cannot create or verify this new property. Needs hirecarl.com ownership verification, sitemap submission after deployment and URL Inspection for the key public URLs. |
| Bing Webmaster Tools and IndexNow | Blocked | No usable `bing-real-check` helper found under the shared tools. Bing property verification and verified IndexNow key publication were not in place. Submit after verifying ownership and serving the key and canonical URLs. No live submission. |
| AI crawlers and Cloudflare | Was already fine / blocked | Live robots.txt allows crawling. GET probes to both hosts with GPTBot, OAI-SearchBot, ClaudeBot, Claude-SearchBot, PerplexityBot and Applebot-Extended user agents returned 200. This does not prove the policy for verified bots. The ops token gets 403 on Bot Management and WAF rule reads. Confirm the dashboard settings for Block AI Bots and Managed robots.txt. Search for Agents is off. Its helper provisions AI Search and targets a separate list that does not include this site. No paid or unverified billing route was used. |

## Measurement and feedback

| Item | Status | Evidence or blocker |
| --- | --- | --- |
| Cloudflare Web Analytics | Done (PR) / blocked | Existing Cloudflare site found by API with auto-install enabled. No beacon tag observed in live HTML returned by the two hosts. The PR allows the beacon in the hosted CSP and supports a manual public site token if edge injection is not working. Verify a received beacon on both hosts after deployment, using one installation mode only. |
| GA4 key events | Blocked | No live GA tag or verified Carl property was available. The privacy policy does not describe GA4 and buyer copy is out of scope. Use a Carl web stream and approved disclosure, then configure `sign_up` at first successful Slack sign-in, `add_to_slack` after the workspace link persists, and `purchase` after verified Stripe credit fulfillment, deduplicated by transaction. Do not count clicks or a success URL as conversions. Mark the events as key events and verify receipt in GA4. |
| Shared feedback | Done / done (PR) / blocked | Registered `hirecarl` for the two hosts with auto-deploy and invites off. Collector config returned 200 for each origin. This PR adapts the allowlisted `/_fb/*` proxy for Workers and adds the optional same-origin tag. Set `FB_ORIGIN` on the hosted web Worker and run the prescribed `live-check.mjs` after deploy, without submitting feedback. The attempted live-check could not launch stock Chromium in the sandbox, and the live widget endpoints still return 404 since no deploy occurred. Local proxy tests do not imply a live rollout. |

## Safety and operations

| Item | Status | Evidence or blocker |
| --- | --- | --- |
| UAE block before Checkout | Done (PR) / blocked | Credit packs, custom top-ups and the plan now require billing country in the app before the Stripe session. An AE declaration, existing Stripe billing address or trusted edge IP refuses before session creation. The existing `checkout_attempts` audit and Stripe metadata preserve detected IP country. No shared `uae-block` module was present. Carl already uses Cloudflare edge geolocation and the country normalization from the Shipper pattern, with signed forwarding instead of third-party IP lookup. Card issuing country is never used. |
| Remaining UAE payment cases | Done (PR) / blocked | Auto top-up screens billing country and stores the consent IP country. The PR rechecks billing country before replaying a pending charge with no known PaymentIntent. No visitor IP exists on automated renewals. A buyer can still enter a different address in Stripe-hosted Checkout after the app's precheck. Existing signed webhooks can refund or cancel those payments, but that is not a pre-session block for the later address. Verify trusted edge forwarding and a Stripe-side pre-charge billing-country control on both Stripe accounts, including renewals, before treating the block as fully verified. Do not use card-country rules or buy a Radar upgrade as part of this job. |
| Soft limits, billing caps and spike alerts | Was already fine / blocked | Code already has prepaid credit gating, per-member limits, BYOK daily sandbox and tool limits, and opt-in auto top-up with monthly caps and a cooldown. Full vendor caps or minimum prepaid balances, auto-reload settings, global daily spend limits and the 70% / 10x / unexpected charge alert were not verified in production. No billing dashboard or paid traffic was used. |
| Email collection | Was already fine / blocked | Slack sign-up requires a verified email, which is stored in Carl's D1 users table. Mocked sign-up and provisioning are covered by tests. A separate, exportable opt-in pot for unsigned returning visitors is not implemented. Do not repurpose account emails as marketing opt-ins. No email was sent or scheduled. |
| Domain renewal and backups | Done / blocked | Added `hirecarl.com` to renewals using Verisign RDAP's 2027-12-08 expiry and Cloudflare as registrar. This row opts out of automated email to respect Daniel's send rule. Registrar auto-renew was not readable with the ops token. Hosted D1 backups and restore access were not verified. |
| Product pulse | Done | Registered Carl with the canonical domain, shared feedback slug and the existing ops token that can read the zone's RUM site. No extra job or manual ping. |

## Copy and public crawl

- Done. Crawled public HTML on both hosts and followed internal public links. Checked the five public pages, the linked onboarding guide, health, robots, sitemap, favicon and true 404 responses. Signed-out app and usage routes redirect. No obvious lorem ipsum, TODO or test marker in the visible HTML. Public screenshots and crawl evidence are kept in the job output directory.
- Daniel's copy was not rewritten. Owner review items are use of `open-source` versus `open source`, ensuring the illustrative Slack exchanges and sample prices are understood as examples, and aligning the current privacy policy with any new analytics or feedback data use before enabling extra collection. The repository license is unchanged.
- Concurrent work. PR #30 is an unmerged Viktor cost preview. The hosted billing work was already on main at this drill's starting commit. Job #233 owns SEO research and drafts. No access to another Claude chat transcript was assumed and no parallel work was merged into this branch.
- Done. Saved a standalone operational memory entry with the two domains, known account ownership evidence and deploy path. Dashboard account ownership is not guessed.
