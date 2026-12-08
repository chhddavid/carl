# 0023: Coding pilot: bounded tool loop, GitHub installation tenancy and automatic PRs

- Status: Proposed
- Date: 2026-12-04
- Deciders: Maintainers
- Amends: [0012](0012-approvals-and-security.md) (opening a PR on a new branch is Auto)
- Builds on: [0006](0006-code-sandbox.md), [0007](0007-integrations-mcp-and-github.md), [0012](0012-approvals-and-security.md), [0018](0018-paid-before-use.md), [0022](0022-hosted-slack-installs-and-tenancy.md)

## Context
M3 must let a new hosted customer sign in, add Carl to Slack, install Carl's GitHub App on a repo, and tag `@carl` with a task. Carl then changes the code in a sandbox, runs the tests, opens a PR and posts the link in the thread. The task runner makes one model step today. ADR 0006 left the authenticated push unverified, and ADR 0007 did not say how an installation is tied to a paying org.

## Decision

### Linking a GitHub installation to an org
- GitHub sends `installation_id` to the setup URL, and the docs warn it can be spoofed. Carl never links an installation from that parameter alone.
- `apps/web` runs two steps. `GET /github/install` sends the signed-in owner or admin to `https://github.com/apps/<slug>/installations/new`. The setup URL, `GET /github/setup`, then starts the app's OAuth web flow with a random state in a signed, short-lived cookie bound to the session and org, as the Slack install does (ADR 0022). `GET /github/callback` checks the state, exchanges the code for a user token, and calls `GET /user/installations`. The setup URL must carry an `installation_id`, and Carl links that one installation only if it is in the user's list **and** the GitHub user has authority over its account: the same user for a personal account, or an active org admin (`GET /user/memberships/orgs/{org}`) for an organization. A plain org member could otherwise claim the whole org installation. The membership check needs the app's organization **Members: read** permission. The user token is used once and is not stored.
- D1 table `github_installations`: `installation_id` (unique), `org_id`, account login and type, who linked it and when. An installation linked to another org is refused, never moved, as with Slack workspaces.
- **Tenancy check on every use.** For a task in Slack team T, the agent resolves T to org O (ADR 0022), asks GitHub with the app JWT which installation covers `owner/repo` (`GET /repos/{owner}/{repo}/installation`), and proceeds only if that installation is linked to O. The check runs again right before Carl publishes. Org A can never mint a token for org B's installation, even for a repo both could name.

### Tokens never enter the sandbox for writes
- Before the loop starts, Carl mints a **read-only** installation token for the one repo (`contents: read`, `issues: read`) and clones with a command-scoped credential helper, before any model-chosen command has run in the container. The token is not written to git config and expires within the hour.
- When the loop ends, the Worker mints a **write** token for the one repo (`contents: write`, `pull_requests: write`) and pushes through GitHub's Git Data API: it reads the changed files out of the sandbox, creates blobs, a tree on top of the base commit, a commit and a new `carl/…` branch ref, then opens the PR. The write token never enters the container, so code the model ran there cannot read it from the environment or `/proc`.
- This counts as Carl's authenticated push: it is authenticated as the app installation and creates the branch on GitHub. It is not `git push`. Symlinks, executable bits and deletions are carried over. Submodules, Git LFS and changes above a size cap (200 files, 5 MB) are refused with a message.
- The branch must not be the default branch, the ref must not exist yet, and Carl never calls a merge endpoint. `decideTool` already returns Off for a default-branch push and for merges, and Ask for any other push.

### The bounded tool loop
- A coding task starts when the triggering message names a GitHub repo or issue URL and the deployment has the GitHub App and sandbox configured. Other messages keep the single-step reply. Slack can deliver one post as both `app_mention` and `message`, so the thread runs at most one coding task per message `ts`.
- Tools: `run` (a shell command in the repo, with a timeout and a capped output tail), `read_file`, `write_file`, `edit_file` and `propose_pr` (title, body, test command). Paths stay inside the checkout. Tool results are labeled untrusted data, like chat messages.
- Each model step is its own `streamText` call with `stopWhen: isStepCount(1)`. Carl reserves before every step from a conservative input-size estimate plus `maxOutputTokens`, and settles to the reported usage after it. A step the balance cannot cover stops the task with the out-of-credits message.
- Caps per task: 40 model steps, 12 minutes of wall time (inside the 15-minute queue consumer limit), 16 KB of output per tool result.
- Sandbox time is a separate `sandbox` spend: reserved at the instance rate times the 12-minute cap when the sandbox starts, and settled to the elapsed time when the task ends. Rates come from the price table.
- The sandbox is a container Durable Object, one per thread, on `standard-1`, idle timeout 10 minutes. For M3 it is configured only in the `hosted` Wrangler environment, so the self-host Deploy button keeps working without Workers Paid.

### The pull request is the review step
- Opening a PR on a new `carl/…` branch is **Auto**, not Ask. A PR changes nothing until a human merges it, Carl can never merge, and the default branch is never pushed. A Slack approval before the PR added a click and showed less than the PR itself does. This amends ADR 0012's "writes after untrusted content are Ask" for this one action; default-branch pushes and merges stay Off.
- When the model calls `propose_pr`, Carl re-runs the test command itself, re-checks tenancy, publishes the branch, opens the PR, destroys the sandbox and settles its time. If PR creation fails after the branch was created, Carl deletes that branch.
- The branch is `carl/<slug>` from the PR title (lowercase, at most 40 characters), with `-2` … `-9` or a random suffix when the name is taken.
- The PR description is short: what changed and why, `Fixes #N` for an issue, and the test command with its result. When the repo has a PR template, the model fills that instead.
- Slack shows one progress message, edited in place, which ends as the PR link, a one-sentence summary and the test result.
- Slack can deliver one post as both `app_mention` and `message`, so each thread processes a message `ts` once.

## Consequences
- The pilot flow runs end to end on hosted with one GitHub App and no tokens stored at rest.
- Linking needs the GitHub App to have a client ID and secret for the OAuth web flow, plus the setup and callback URLs.
- The model's shell commands still have internet access, which the clone needs and many test suites need. Egress allowlists through outbound interception come later (ADR 0006).
- Pushing through the Git Data API skips the repo's own git hooks and cannot push LFS objects.
- Coding is not available to self-hosters until the sandbox add-on step lands.

## Alternatives considered
- An Approve button in Slack before the PR: built and tested first, then dropped. It added a step and showed less than the PR does, and the PR already blocks any change until a human merges.
- Trusting `installation_id` from the setup URL: anyone could link another org's installation.
- `git push` from the sandbox with a command-scoped write token: simpler, but a process the model started could read the token from `/proc` during the push.
- An egress gateway that injects the token for `git-receive-pack`: the right long-term shape, but outbound interception is not verified on Cloudflare yet.
- One multi-step `streamText` call: cannot reserve before each step, which ADR 0018 requires.

## Sources
- https://docs.github.com/en/apps/creating-github-apps/registering-a-github-app/about-the-setup-url
- https://docs.github.com/en/rest/apps/installations
- https://docs.github.com/en/rest/apps/apps
- https://docs.github.com/en/rest/git/trees
- https://developers.cloudflare.com/queues/platform/limits/
