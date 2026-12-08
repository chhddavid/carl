# 0006: Cloudflare Sandbox per thread, optional for self-hosters

- Status: Proposed
- Date: 2026-12-02

## Context
Viktor's key capability is "its own computer": running code, producing files and editing repos. Cloudflare Sandbox:
- runs containers billed per 10 ms while active
- includes 375 vCPU-min and 25 GiB-h in Workers Paid
- cold-starts in about 1 to 3 seconds
- has an ephemeral disk, R2 mounts and snapshots in beta
- supports outbound HTTP interception
- needs Workers Paid, and is probably **not** provisioned by the Deploy button (unverified)

SDK 1.0 (Oct 2026) is a rewrite. The richer `exec` and `gitCheckout` APIs are documented as legacy 0.x.

## Decision
- One sandbox per `ThreadAgent`, on instance type `standard-1` (1/2 vCPU, 4 GiB). It sleeps after 10 minutes idle.
- Our own image, `container/Dockerfile`: Debian slim with Node 22+, Python 3, git, gh, ripgrep, and common data libraries (pandas, matplotlib).
- Tools exposed to the model: `run` (shell, with streaming output), `read_file`, `write_file`, `upload_to_thread`, `git_*` and `open_pr`, using GitHub installation tokens scoped to one repo and minted per task.
- Egress goes through outbound interception, so we can log it and, later, enforce allowlists. GitHub credentials are added by an egress gateway in the Worker, so the token never enters the container (see the spike result).
- We target **SDK 1.x**. The day-1 spike (below) confirmed it: we **stay on 1.x**.
- **The sandbox is a feature flag.** Self-host deploys work without it (chat, MCP, memory and schedules). Enabling it is documented as one command (`pnpm deploy:sandbox`) on Workers Paid.

## Consequences
- The launch demo ("fix this bug, open a PR") works on the hosted version from day 1.
- The self-host Deploy button stays truly one-click. The sandbox is an add-on step.
- Cost per coding task is roughly a few cents of container time plus model tokens. It is metered into the ledger (ADR 0008).

## Alternatives considered
- E2B or Daytona: mature, but they cost money and add a second vendor.
- GitHub Actions as the runner: $0, but slow (about 30 s or more to start) and repo-only. Kept as a possible fallback.
- Running Claude Code or Codex CLI inside the sandbox: strong coding, but tied to one model vendor. We may add it later as an optional "coding harness" tool.

## Spike result (2026-12-02)

Tested `@cloudflare/sandbox` 1.0.3 with Wrangler 4.170.0 under local `wrangler dev` (Docker). Code and captured output are on branch `spike/sandbox-1x` (`spike/sandbox/RESULT.md`). Nothing was deployed.

**Verdict: stay on 1.x.** Every capability we need has a working 1.x path:

| Need | 1.x path | Result |
|---|---|---|
| Start a sandbox | Our own SQLite-backed Durable Object; `getByName()`, then `this.ctx.container.start({ image, enableInternet })` and `setInactivityTimeout()` | Cold start to first output 0.78 s locally; warm 0.06 s |
| Streamed output | `container.exec(argv, { stdout: "pipe", stderr: "pipe" })`, both streams read concurrently and framed as server-sent events by our code | stdout and stderr arrived in timed chunks one second apart |
| Timeouts | GNU `timeout --kill-after` inside the container (1.x has no timeout option) | A command ignoring SIGTERM was killed after 2.1 s, exit 137 |
| Git | Git installed in our image; `git clone`, `commit` and `push` run through `exec()` | Clone from GitHub, commit and push to a bare repo worked |
| Per-command env | `exec(argv, { env })`; nothing persists between calls | Variable visible only in the call that set it |

What 1.0 changed, and how this ADR adapts:
- The 0.x helpers (`getSandbox`, `exec` with `onOutput`, `execStream`, `gitCheckout`, sessions, `sleepAfter`) are gone. `packages/sandbox` wraps the native Container API behind our own `Sandbox` interface, so another change in the SDK stays contained.
- Base images ship no git. Our Dockerfile copies `sandbox-shim` from `cloudflare/sandbox:<sdk version>` (tag matched to the installed SDK) into our own base with git, CA certificates and coreutils.
- `enableInternet` now defaults to `false`; we enable it per sandbox and route it through interception.
- The instance type is passed to `start({ instance })` rather than set in the wrangler config, and idle shutdown uses `setInactivityTimeout()` (at most 6 hours).

Not verified:
- **An authenticated push to GitHub.** Cloudflare's documented git gateway injects the token on `github.com` but allows only `git-upload-pack`, so pushes return 403. We will write our own gateway that also allows `git-receive-pack` for the single repo the task's token is scoped to. The fallback is a command-scoped credential helper with a short-lived, repo-scoped installation token, which works with git but exposes the token to that one command. To be tested in the GitHub milestone.
- Behaviour on Cloudflare's network (cold starts, egress interception, billing). Local timings are from Docker on a laptop.
- Deploy button and container provisioning on Cloudflare. See [0024](0024-one-click-self-host.md) for the self-host deploy and sandbox add-on.

Local-dev notes for contributors: Docker must be running; on Colima the image build may need `WRANGLER_CI_OVERRIDE_NETWORK_MODE_HOST=1`.
