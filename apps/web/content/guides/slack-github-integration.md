# Set up the Slack GitHub integration without flooding your channel

Start with 1 repository, 1 internal channel, and pull request events only. That gives people a place to notice changes ready for review without making them read every commit. Use a separate scheduled reminder if reviewers forget what's still assigned to them. And if a Slack thread contains a bug, file an issue first unless the next step is already clear enough to start changing code. [GitHub's Slack setup and notifications guide](https://docs.github.com/en/integrations/how-tos/slack/customize-notifications)

## How to connect GitHub to Slack

Pick the repository and the Slack channel together. For example, put updates from the private `example-org/checkout` repository in `#checkout-review`, not in a company-wide channel or one shared with a vendor. Think about who should see the titles and discussion around the work, not just who can open the links. The examples below use a fictional repository and channel. Replace both with your own.

1. **Install the official app in the right workspace.** Open [GitHub for Slack](https://slack.github.com/), choose **Add to Slack**, and check the workspace name before granting access. Ask a Slack admin to handle the install if needed. If there's already an installation in the intended workspace, use it. [GitHub's install instructions](https://docs.github.com/en/integrations/how-tos/slack/integrate-github-with-slack#installing-the-github-integration-for-slack-in-a-single-workspace)
2. **Invite the app to the destination channel.** Go to `#checkout-review` and enter `/invite @github`. If asked to connect your GitHub account, follow the prompt. You can also start a DM with the GitHub app and follow its connection link. Check that you authorize the intended GitHub account. The app being installed in the workspace and your account being connected are separate things. [GitHub's account and slash command instructions](https://docs.github.com/en/integrations/how-tos/slack/use-github-in-slack#connecting-your-github-account-to-the-github-app-in-slack)
3. **Subscribe from the channel where you want the alerts.** Use the exact owner and repository name from the GitHub URL. If access to a private repo is blocked, ask the GitHub organization admin to check what the app installation can access. Ask about the specific repo rather than expanding access across the organization for a pilot. [GitHub's setup instructions](https://docs.github.com/en/integrations/how-tos/slack/integrate-github-with-slack) · [GitHub's Slack permission reference](https://docs.github.com/en/integrations/reference/slack-permissions)
4. **Verify the subscription and the signal.** List subscriptions from that same channel. Then mark a safe test draft ready for review and check that the Slack link opens the exact pull request. The list confirms where you've subscribed. The event proves that the path actually works. [GitHub's command reference](https://docs.github.com/en/integrations/how-tos/slack/use-github-in-slack) · [GitHub's event list](https://docs.github.com/en/integrations/how-tos/slack/customize-notifications#notifications-enabled-by-default)

```text
/github subscribe example-org/checkout
/github subscribe list
```

![Three setup checks leading to an alert: install the app in the Slack workspace, invite it and subscribe in the target channel, then mark a test GitHub pull request ready for review.](img/slack-github-integration/connection-checks.svg)

A repository subscription doesn't set the default repository for Copilot tasks. If you also use `/github settings` to set an agent's default repo, verify that choice separately. A channel can watch one repository while an agent request selects a different one. [GitHub's notification and agent setup](https://docs.github.com/en/integrations/how-tos/slack/integrate-github-with-slack#choosing-what-to-configure-next)

## Make it a PR channel, not a commit feed

The default subscription includes issues, pull requests, default-branch commits, releases, and deployment updates. For a new, dedicated review channel, keep `pulls` and turn off the other default events. If you're changing an existing channel, inspect its subscriptions first so you don't remove a release or deployment feed somebody depends on. [GitHub's notification defaults](https://docs.github.com/en/integrations/how-tos/slack/customize-notifications#notifications-enabled-by-default)

```text
/github unsubscribe example-org/checkout issues commits releases deployments
/github subscribe list features
```

A `pulls` subscription covers new or merged PRs and drafts marked ready for review. It isn't a list of pending review requests, and it isn't a feed of individual reviews. If teammates need the reviews too, enable `reviews` and leave them in the PR thread at first. Enable `comments` separately only if people need that discussion in Slack. Before turning on channel-wide comment or review broadcasting, check whether people are already finding the information in the thread. [GitHub's event settings](https://docs.github.com/en/integrations/how-tos/slack/customize-notifications) · [GitHub's threading and broadcasting rules](https://docs.github.com/en/integrations/how-tos/slack/use-github-in-slack)

### Worked example: show checkout handoffs only

Suppose the repository includes billing, shipping, and checkout code. The checkout team wants only PRs someone has deliberately handed over, not everything targeting the default branch. First prove an unfiltered ready-for-review event reaches the channel. Then create a label named `slack-review` in GitHub and add this required-label filter from the Slack channel. GitHub allows 1 required label filter per repository, so don't assume adding a second label creates an either-or rule. [GitHub's label filters](https://docs.github.com/en/integrations/how-tos/slack/customize-notifications#label-filters-for-issue-and-pull-request-notifications)

```text
/github subscribe example-org/checkout +label:"slack-review"
/github subscribe list features
```

| Test                                                             | What you should see                                                                                                    |
| ---------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| Apply `slack-review` to a test draft, then mark it ready         | A PR alert arrives with the correct repo and PR link.                                                                  |
| Mark a different, unlabeled test draft ready                     | No PR alert from this subscription for that draft.                                                                     |
| Observe a normal default-branch commit after disabling `commits` | No standalone commit alert. If there's still a message, inspect whether it's a workflow or another app's notification. |

Label the draft **before** marking it ready so the label is present when the event happens. Use 2 different PRs for the filter test so an existing thread doesn't confuse the result. If neither test arrives, remove the filter and retest a new ready event before changing permissions. To roll back, run `/github unsubscribe example-org/checkout +label:"slack-review"`. If the pilot channel itself is no longer needed, `/github unsubscribe example-org/checkout` removes the repository subscription there. [GitHub's filter removal instructions](https://docs.github.com/en/integrations/how-tos/slack/customize-notifications#removing-label-filters) · [GitHub's command reference](https://docs.github.com/en/integrations/how-tos/slack/use-github-in-slack)

## Choose the right mechanism for each job

The quickest test is to finish the sentence “I want Slack to tell me when…” If the answer is “a PR changes state,” subscribe to events. If it's “I still owe a review tomorrow morning,” set a reminder. If the question is what should happen about a bug, give it an issue number before deciding how to implement a fix.

| What you need                                                   | Start here                                                                                                                                                                                                                                                                                                                                                       | Keep separate                                                                  |
| --------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| A shared feed for a repo's pull requests                        | GitHub app with `pulls` enabled. [Event settings](https://docs.github.com/en/integrations/how-tos/slack/customize-notifications)                                                                                                                                                                                                                                 | A channel event isn't a personal queue.                                        |
| A reminder of review requests still waiting on you or your team | GitHub scheduled reminders. [Personal setup](https://docs.github.com/en/subscriptions-and-notifications/how-tos/managing-your-scheduled-reminders) · [Team setup](https://docs.github.com/en/organizations/organizing-members-into-teams/managing-scheduled-reminders-for-your-team)                                                                             | Don't enable every review event to fix a missing reminder.                     |
| Workflow runs in a channel without all repo activity            | Subscribe to `workflows` and choose the workflow names, events, or branches that matter. [Actions filters](https://docs.github.com/en/integrations/how-tos/slack/customize-notifications#actions-workflow-notifications)                                                                                                                                         | Put CI in a different channel if the people acting on it aren't the reviewers. |
| A durable record of a Slack bug report                          | Open a GitHub issue with `/github open OWNER/REPO`. [Issue command](https://docs.github.com/en/integrations/how-tos/slack/use-github-in-slack)                                                                                                                                                                                                                   | Filing an issue doesn't change the code.                                       |
| A proposed fix people can inspect                               | GitHub Copilot cloud agent or a separately configured self-hosted agent such as Carl. [GitHub Copilot's Slack rollout](https://github.blog/changelog/2026-11-06-github-copilot-in-slack-and-teams-is-generally-available/) · [Carl's coding setup](https://github.com/hirecarl/carl/blob/main/apps/agent/README.md#4-enable-coding-and-analysis-on-workers-paid) | Review the diff and checks before deciding whether to merge.                   |

For a personal reminder, open GitHub **Settings**, choose **Scheduled reminders** under **Integrations**, and open the configuration for your organization. Authorize the Slack workspace, choose the days, time, and time zone, then select **Review requests assigned to you** and click **Create reminder**. If you're changing an existing reminder, save with **Update reminder** instead. [Personal reminder instructions](https://docs.github.com/en/subscriptions-and-notifications/how-tos/managing-your-scheduled-reminders)

For a team reminder, a team maintainer or organization owner can go to the team's **Settings** and open **Scheduled reminders** after an organization owner authorizes the Slack workspace. Choose the channel and tracked repositories. If the channel is private, invite the app there. For Slack @mentions in the reminders, each user needs to connect their GitHub account with `/github signin`. Turn on **Require review requests** if the reminder should list only PRs explicitly assigned for review. Test with a pending review that meets the reminder's minimum age and staleness settings. Leave it pending through the scheduled time. An immediate PR card in a channel doesn't prove reminder delivery. [Team reminder instructions](https://docs.github.com/en/organizations/organizing-members-into-teams/managing-scheduled-reminders-for-your-team)

![A decision diagram routing repository events to a channel subscription, pending reviews to a scheduled reminder, and bug reports to an issue before any optional coding work.](img/slack-github-integration/choose-the-workflow.svg)

## Turn a Slack bug report into a useful GitHub issue

Imagine someone writes, “Checkout shows the old shipping total after changing country.” Before filing, search the target repo for the same symptom. If an issue already exists, add the new reproduction details there if appropriate and put that issue link back in the Slack thread. Otherwise run the command below and check the repository in the dialog before submitting. If you use GitHub's issue dialog without naming a repo, it can select the last repo used in the channel. [GitHub's issue tutorial](https://docs.github.com/en/integrations/tutorials/slack/create-issues) · [GitHub's command reference](https://docs.github.com/en/integrations/how-tos/slack/use-github-in-slack)

```text
/github open example-org/checkout
```

A useful title is **Shipping total stays stale after changing country**. In the description, write how to reproduce it with a test cart, what the total did, and when it should refresh. Note whether refresh fixes it if you've checked. Keep customer addresses and raw support transcripts out of the issue. Include a Slack permalink only if the issue audience should have it, and put the essential reproduction steps in GitHub so a reviewer needn't open Slack to understand the bug. Copy the resulting issue URL back to the original thread.

If the fix is clear enough to assign, the issue can also be the starting point for a coding task. GitHub's `@GitHub` Copilot integration requires a paid Copilot plan for cloud agent work and write access to each repository selected for the session. Carl is self-hostable and uses a separate GitHub App for coding. The project calls its public repository open source. Its current license restricts competing commercial use and adds an Apache 2.0 option for each version after 2 years. Once coding is enabled and a repository is selected for that app, you can mention Carl with the issue URL. Carl can open a PR on a new branch and reply in the Slack thread with the link and test result. Carl blocks default-branch writes and merges. [GitHub's cloud agent prerequisites](https://docs.github.com/en/copilot/how-tos/copilot-integrations/integrate-cloud-agent-with-slack) · [Carl's coding documentation](https://github.com/hirecarl/carl/blob/main/apps/agent/README.md#4-enable-coding-and-analysis-on-workers-paid) · [Carl's repository](https://github.com/hirecarl/carl) · [Carl's license](https://github.com/hirecarl/carl/blob/main/LICENSE)

For this example, ask for a PR that refreshes shipping totals when the destination country changes, adds a regression test, and leaves payment behavior unchanged. The issue records what went wrong, the PR proposes the change, and the original Slack thread points people to both.

## Troubleshoot before reinstalling

- **No channel alerts at all.** Check that the app is in the intended channel, then use `/github subscribe list` there. Confirm the full owner and repo path and the GitHub installation's access. Reproduce the problem with a new event, rather than waiting for old activity to replay. [Setup and command reference](https://docs.github.com/en/integrations/how-tos/slack/integrate-github-with-slack)
- **Some alerts arrive but the one you need doesn't.** Run `/github subscribe list features` and check for a required label or disabled event. For reviews and comments, look in the existing PR thread. For a missing @mention, check that your Slack and GitHub identities are linked. If you linked GitHub in multiple Slack workspaces, notifications mentioning you work only in the most recently linked workspace. [Filters](https://docs.github.com/en/integrations/how-tos/slack/customize-notifications) · [Threads and mentions](https://docs.github.com/en/integrations/how-tos/slack/use-github-in-slack)
- **The channel still feels noisy.** Identify the message type before editing the subscription. A workflow run can be subscribed separately from a commit. If the same event lands twice, compare the app names and check whether your team also configured a workflow to post its own Slack message. [GitHub's workflow notification settings](https://docs.github.com/en/integrations/how-tos/slack/customize-notifications#actions-workflow-notifications)

Before rolling out to more teams, write down the channel owner, the approved repository and channel audience, what gets posted, what stays quiet, and where missed-review reminders go. Keep the 2 test PR links so the next person can repeat the checks. If nobody can say who should act on a notification, don't add it yet.

If you still need to decide whether to make a code change, start with the [Slack bug triage template](/guides/slack-bug-triage-template). For a bounded implementation job, see the [Slack coding agent pilot](/guides/slack-coding-agent) or the [Grok Build setup for Slack](/guides/cursor-slack-integration).

## FAQ

### Can GitHub send alerts to a private Slack channel?

Yes. Invite the app to the private channel and subscribe from there. When the repository is private too, check repository access and keep the Slack audience appropriate for the information you plan to share. Test with a fresh PR event rather than treating a link preview as proof of delivery. [GitHub's channel setup](https://docs.github.com/en/integrations/how-tos/slack/integrate-github-with-slack) · [GitHub's private-channel reminder setup](https://docs.github.com/en/organizations/organizing-members-into-teams/managing-scheduled-reminders-for-your-team#creating-a-scheduled-reminder-for-a-team)

### Why doesn't Slack preview a GitHub link even though alerts work?

Previews are different from subscriptions. Check Slack's preview preferences, try with 1 link in a message, and avoid reusing one already shared in that channel in the last 30 minutes. For private repositories, check that the link poster has connected GitHub, hasn't declined previews, and that the app is in the channel. [GitHub's link preview rules](https://docs.github.com/en/integrations/how-tos/slack/use-github-in-slack#unfurling-links-to-github-activities-in-slack)

### Does the standard GitHub.com app work with GitHub Enterprise Server?

No. GitHub Enterprise Server uses a private Slack app configured for the server instance. Ask the administrator to use the instructions for the installed server version. Don't use Enterprise Server instructions for a repository hosted on GitHub.com. [GitHub Enterprise Server 3.21 setup](https://docs.github.com/en/enterprise-server@3.21/integrations/how-tos/slack/integrate-github-with-slack)
