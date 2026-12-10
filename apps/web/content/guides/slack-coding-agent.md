# Fix a GitHub issue with a Slack coding agent

Give a Slack coding agent a bug someone can reproduce, an exact GitHub issue link, and a reviewer who knows what the fix should do. With Carl’s coding add-on enabled and the GitHub App installed on the right repository, mention `@Carl` in the bug thread. Carl works in a sandbox, opens a pull request on a new branch, and posts the link and test result in that thread. It cannot write to the default branch or merge the PR. [Carl coding setup][carl-coding]

That makes the original thread a useful record of what the team agreed to fix. Put the final acceptance criteria on the GitHub issue too, so a reviewer doesn’t need to read 40 Slack messages to understand the change. If the team only wants to capture the bug or follow repository updates, the GitHub integration for Slack can file issues and send notifications without starting a coding job. [GitHub in Slack][github-in-slack]

![Slack issue-to-PR workflow. A team member scopes the issue in Slack, Carl opens a branch and reports the result, and a human checks the diff and CI before merge.](img/slack-coding-agent/issue-to-pr.svg)

## Pick an issue you can verify

A good first task changes 1 behavior in 1 repository. A preferences dialog that closes before saving finishes is a reasonable pilot. “Clean up preferences” leaves the agent to decide whether you want a bug fix, a redesign, or a refactor. The more plausible interpretations there are, the more a reviewer has to reconstruct after the fact.

Use these checks before handing off the issue.

- **Exact target.** The issue URL identifies the owner and repository. For a monorepo, name the affected package and include the targeted test command from that repo’s documentation.
- **Repeatable failure.** Give the shortest reproduction you know. For the dialog, use a test fixture or mock that rejects the save, without a real customer account or a production request.
- **Visible result.** Say what should happen when the save fails, succeeds, and is still pending. Include the values and UI state that matter. Say what should stay unchanged.
- **Clear reviewer.** Name someone who can inspect the diff and run a missing check. Leave work that changes permissions, data contracts, or deployment behavior with the team until the scope is agreed.

If the issue is vague, ask whoever owns the behavior to choose an expected outcome first. For example, “show an error” still leaves questions about whether to retain entered values and whether the user can retry. Resolving those two points in Slack makes the test much easier to write and the PR quicker to review.

## Connect Carl to Slack and GitHub

Start with a disposable private repository and an internal test channel. Put an ordinary test fixture in the repository and leave out production secrets, customer data, and deployments. Opening a branch or PR can start repository automation even if Carl cannot merge. Check for workflows tied to branch creation and PR events, including `pull_request_target`, and keep the pilot separate from anything that ships. [GitHub Actions trigger reference][actions-events]

### Self-hosted Carl

Carl describes its public repository as open source. The current license permits internal use and restricts competing commercial use. Each version also becomes available under Apache 2.0 after 2 years. The basic Worker can reply in Slack. For coding, the documented path adds Workers Paid, a Docker-based sandbox deployment, and a private GitHub App. Run a complete issue-to-PR pilot in your own test repository before offering the workflow to the team. [Carl repository][carl-repo] · [Carl license][carl-license] · [Self-hosted coding guide][carl-coding]

1. **Get a Slack reply first.** Create the app from Carl’s self-hosted manifest, install it, and deploy the base Worker with the Slack and model-provider secrets. Visit the Worker’s `/setup` page, apply the prefilled Slack settings, and verify the Events API URL. Invite Carl into the pilot channel and send a simple mention. A reply tests the Slack path without involving GitHub. [Carl Slack setup][carl-slack]
2. **Compare the Worker settings before you deploy the sandbox.** `pnpm deploy:sandbox` deploys the sandbox environment under the root Worker’s name. Compare the root queue block with `env.sandbox.queues` in `apps/agent/wrangler.jsonc`. Check `env.sandbox.vars` separately for your intended provider, priced model, spend caps, and channel learning settings. Wrangler does not inherit vars and bindings from the top level, and the script’s queue check does not verify those other settings. [Carl deployment script][sandbox-script] · [Carl sandbox configuration][sandbox-config] · [Wrangler environments][wrangler-env]
3. **Deploy the sandbox.** Start Docker and run `pnpm deploy:sandbox` from the repository root. If the script stops because the queues don’t match, reconcile the queue block before retrying. If you installed through the Cloudflare Deploy button, the setup guide says to use that same command in Workers Builds so later deploys keep the sandbox binding. [Carl sandbox setup][carl-coding]
4. **Install the private GitHub App.** On `/setup`, choose **Create GitHub App** and register it. The guide lets you store the downloaded values with `npx wrangler secret bulk carl-github-secrets.json` from the deployment repository root, or set them in the Worker’s **Variables and Secrets** settings. Remove the downloaded secrets file after saving. Install the app only on the pilot repository. [Carl GitHub App setup][carl-coding] · [GitHub App repository selection][github-app]

The repository selection matters more than the channel name. The self-hosted guide says Carl trusts every installation of the configured GitHub App, any Slack workspace member can request a PR on the installed repositories, and Slack Connect guests can mention Carl in shared channels. An internal pilot channel is a place to try the workflow, not an access boundary that limits who can ask. Before installing on another repo, confirm it is appropriate for the app’s actual Slack audience. [Carl’s access boundaries][carl-coding]

### Hosted Carl

If your workspace already has access to hosted Carl, its documented flow starts with an owner or admin choosing **Install GitHub App** in the Carl dashboard. Select the pilot repo on GitHub, then authorize access after GitHub redirects you back to Carl so it can verify the installation. Then try the mention in Slack. Don’t use self-hosted Worker commands to troubleshoot the hosted setup. [Hosted GitHub App setup][carl-hosted]

### Test what should happen and what shouldn’t

Use 2 disposable repos with similar names. Install the app only on the first. Send the issue link for that repo and verify that the PR appears in the correct owner and repo on a new branch. Then send a separate request for an issue in the excluded repo. Expect no branch or PR there. If either check fails, verify the full issue URL and the GitHub App’s installation scope before retrying. Don’t expand access to all repositories just to get a green pilot. [Carl’s repository checks][carl-coding]

## Send the first issue from Slack

Suppose a preferences dialog disappears as soon as someone clicks **Save**, even if saving eventually fails. The team agrees that it should stay open until the request succeeds. The prompt below is an illustrative example, not a live Carl run. Replace the placeholders and add your repository’s actual test command if you have one.

```text
@Carl fix https://github.com/<owner>/<repo>/issues/<number>

Reproduce the failed save in the preferences dialog using a mocked
response. Keep the dialog open while saving. On failure, keep the
entered values and show the error so the user can retry. Close the
dialog only after a successful save.

Keep the change in the preferences flow. Leave the API contract,
other dialogs, and deployment settings unchanged.

Add a regression test for the rejected save. If possible, run it
against the old code and the proposed change. Also test pending and
successful saves. If you cannot reproduce the bug or the issue
contradicts this request, report that before changing the code.

Open a pull request and reply here with the link, the checks and
results, and any checks you could not run.
```

If a release branch is the intended destination, name it explicitly and verify the base on the PR before reviewing. Put any refinement in the issue and the Slack handoff. If support later asks for different error copy, for example, add the approved copy to the issue instead of leaving it buried in a separate thread. That way the person reviewing can distinguish a new requirement from an unintended change.

## Review the PR and the evidence

Open the PR from Slack and check the owner, repository, base, and diff before reading the summary. In this example, a rewrite of the shared dialog framework deserves a closer look even if the preference test passes. Check the CI result on GitHub for the proposed commit separately from any test command Carl reports running in the sandbox. “Couldn’t run” means the behavior still needs verification, even when the code looks right. [GitHub protected branches and required checks][github-branches]

![Review gate for the dialog fix. Confirm the same rejected-save test fails on the base and passes on the PR, then check pending and successful saves. Inconclusive evidence returns to the reviewer for more testing.](img/slack-coding-agent/regression-review.svg)

| Scenario                         | What the reviewer should verify                                                                                                                                         |
| -------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Rejected save, base revision     | Start with changed values and a mocked rejection. The regression test fails because the dialog closes, not because the fixture or setup broke.                          |
| Rejected save, proposed revision | The same test now passes. The dialog stays open, values stay in place, the error is visible, and the user can retry.                                                    |
| Pending and successful saves     | With the response held pending, the dialog remains open. Once it resolves successfully, it closes. This catches a fix that simply stops the dialog from closing at all. |
| CI and any manual check          | The relevant check ran on the proposed commit. If the test doesn’t prove the error is reachable or readable with the keyboard, verify that separately.                  |

Use the same inputs and assertions on both revisions. If both pass, first check whether the fixture actually rejects the request. If the old revision can’t run, note that you did not verify the baseline and record what you could reproduce another way. Don’t claim the agent proved a fix that the available evidence doesn’t show. Required reviews and status checks should remain on the repo. Carl’s own restrictions don’t govern what other users or integrations can merge. [Carl coding boundaries][carl-coding] · [GitHub protected branches][github-branches]

## Troubleshoot the first run

| Symptom                                  | Next useful check                                                                                                                                                                                                                                                      |
| ---------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| No reply to a simple Slack mention       | Try a plain mention in the pilot channel. Confirm the app is installed and invited, the Events API URL is verified, and the manifest and token match the installed app. Separate this from GitHub troubleshooting. [Carl Slack setup][carl-slack]                      |
| Slack works but coding is unavailable    | In self-hosted mode, check whether you deployed with `pnpm deploy:sandbox` and kept that deploy command for later Builds. Then compare `env.sandbox` queues and vars with what you intended. [Carl sandbox setup][carl-coding] · [Wrangler environments][wrangler-env] |
| Request doesn’t return a PR              | Read the thread response first. Check the exact issue URL against the app’s selected repositories. For hosted Carl, confirm you completed the dashboard authorization after returning from GitHub. [Self-hosted setup][carl-coding] · [Hosted setup][carl-hosted]      |
| PR exists but the test result is missing | Ask for the exact command and what blocked it. If the workspace package or dependency setup was missing, have the reviewer run the repo’s documented check before merging. Treat a PR and a passing test as separate outcomes.                                         |
| Wrong base or extra files in the diff    | Leave the PR unmerged. Restate the intended base and file or package boundary. Ask the reviewer to check the revised comparison before considering approval.                                                                                                           |

## Choose the Slack workflow that matches the job

| Your starting point                                                                                   | Best fit for the pilot                                                                                                                                                                                             |
| ----------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| There’s already a bug thread and an agreed issue. You want the PR link back in that thread.           | Use Carl with its coding add-on and a selected repository. Self-host if your team wants to operate the Worker and sandbox. [Carl coding setup][carl-coding]                                                        |
| Your team already uses paid GitHub Copilot and wants to steer a task together in a dedicated channel. | Start with `@GitHub`. GitHub’s docs say starting or steering changes requires write access to every selected repo. Once Copilot creates a code channel, steer the session there. [Copilot in Slack][copilot-slack] |
| The goal is to file a bug or follow PR activity, with no code change from an agent.                   | Use the GitHub Slack integration. `/github open OWNER/REPO` starts issue creation, while `/github subscribe OWNER/REPO` sets up notifications. [GitHub in Slack][github-in-slack]                                  |

If you’re evaluating 2 coding workflows, give them the same small issue in an approved test repo. Compare what each reviewer receives, how much clarification is needed, and whether the evidence is enough to confirm the behavior. One reviewable PR is a better signal for this use case than a shorter time to first reply.

If the report isn't actionable yet, use the [Slack bug triage template](/guides/slack-bug-triage-template). For issue creation and PR alerts alone, set up the [native Slack GitHub integration](/guides/slack-github-integration). Compare the operator-owned route with [Codex in Slack](/guides/codex-slack-integration) if both are candidates.

## FAQ

### Can I create a GitHub issue from Slack without Copilot?

Yes. With the GitHub integration installed, link your GitHub account and use `/github open OWNER/REPO` to start the issue form. Check the target repo before submitting. That files the work but does not ask an agent to fix it. [GitHub issue creation in Slack][github-issue] · [GitHub slash commands][github-in-slack]

### Can I fix a GitHub issue from Slack without Copilot?

Yes. Carl accepts a GitHub issue link in a Slack mention when its coding add-on is enabled and the GitHub App is installed on that repo. The output is a PR for review, not a merged fix. [Carl coding setup][carl-coding]

### Can someone review or merge a pull request in Slack?

Slack Code supports reviewing and merging PRs in code channels created by supported agents when the organization connects the Slack Code GitHub app and the person links a GitHub account with the necessary access. Repository rules still apply. That person is acting under their own account. It doesn’t give Carl the ability to merge. [Slack Code GitHub setup][slack-connect] · [Slack Code review and merge instructions][slack-pr] · [Slack Code PR rollout][slack-rollout] · [Carl coding boundaries][carl-coding]

[carl-repo]: https://github.com/hirecarl/carl
[carl-license]: https://github.com/hirecarl/carl/blob/main/LICENSE
[carl-slack]: https://github.com/hirecarl/carl/blob/main/apps/agent/README.md#3-connect-slack
[carl-coding]: https://github.com/hirecarl/carl/blob/main/apps/agent/README.md#4-enable-coding-and-analysis-on-workers-paid
[carl-hosted]: https://github.com/hirecarl/carl/blob/main/apps/web/README.md#github-app-setup
[sandbox-script]: https://github.com/hirecarl/carl/blob/main/apps/agent/scripts/deploy-sandbox.mjs
[sandbox-config]: https://github.com/hirecarl/carl/blob/main/apps/agent/wrangler.jsonc
[wrangler-env]: https://developers.cloudflare.com/workers/wrangler/environments/#non-inheritable-keys-and-environments
[github-app]: https://docs.github.com/en/apps/using-github-apps/installing-your-own-github-app
[github-in-slack]: https://docs.github.com/en/integrations/how-tos/slack/use-github-in-slack
[github-issue]: https://docs.github.com/en/integrations/tutorials/slack/create-issues
[actions-events]: https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows
[github-branches]: https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/about-protected-branches
[copilot-slack]: https://docs.github.com/en/copilot/how-tos/copilot-integrations/integrate-cloud-agent-with-slack
[slack-connect]: https://slack.com/help/articles/58175569114259-Connect-your-GitHub-organization-to-Slack-Code
[slack-pr]: https://slack.com/help/articles/58148396890643-Create-review-and-merge-pull-requests-in-a-code-channel
[slack-rollout]: https://slack.com/blog/news/slack-code-pull-request-lifecycle
