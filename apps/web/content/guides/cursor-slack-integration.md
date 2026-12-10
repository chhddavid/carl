# Set up the Cursor Slack integration, now Grok Build

If your team used `@Cursor` in Slack, tag **`@Build`** instead. Grok announced the name change on November 30, 2026 and switched Slack mentions starting December 7. Existing installations don't need to be reinstalled or reauthorized for the rename. Choose the Build app from Slack's mention picker, then verify the repository and base branch on the first run. A Slack mention that starts an agent doesn't prove the agent selected the repo you intended. [Grok Build's rename announcement](https://forum.cursor.com/t/cursor-is-now-grok-build/179623) · [Slack Marketplace listing](https://slack.com/marketplace/A08SKDT6QUW-grok-build) · [Build's current Slack instructions](https://docs.grok.com/build/agents-window/integrations/slack)

## Update the mention without breaking the existing setup

For an existing workspace, start with the request templates your team copies every week. Search for the old mention in pinned runbooks, canned issue replies, and onboarding notes. Update the text, then ask a teammate to pick the actual Build app in Slack rather than paste the old mention as plain text. Keep the existing installation unless you identify a separate configuration problem. The vendor announced the switch to `@Build` on November 30 and says the change to Slack mentions took effect December 7, 2026. [Grok Build's rename announcement](https://forum.cursor.com/t/cursor-is-now-grok-build/179623) · [Slack migration instructions](https://docs.grok.com/build/agents-window/integrations/slack)

Treat an ongoing agent run and the next request separately. For the next request, create a clean test message in an internal channel. For work already in progress, open the existing run and verify the target before asking a teammate to steer it. This keeps old instructions and an incorrect setup from producing the same symptoms. If a team owns multiple workspaces or repos with similar names, record the exact workspace and repository owner rather than just the display name.

| What changed for you                               | First thing to test                                                   | Evidence to save                                                           |
| -------------------------------------------------- | --------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| The app was already installed                      | Select Build in the mention picker and run its help command           | A response from the newly named app in the intended workspace              |
| Another engineer needs to take over                | Have the intended teammate open the same run with their own account   | The run opens for that person, or an access failure is recorded separately |
| Slack starts a run in the wrong project            | Make a new request with an exact repo and branch                      | The target shown in the run matches the marker read from that branch       |
| You only need to search Slack from a coding client | Test the [Slack MCP server](/guides/slack-mcp-server) from the client | An authorized Slack result, without starting a cloud coding run            |

Grok Build documents the rename, commands, and who can follow up on a run. The last row is a separate Slack feature, not a way to invoke Build. [Grok Build's Slack controls](https://docs.grok.com/build/agents-window/integrations/slack) · [Slack's coding-client connector](https://docs.slack.dev/ai/slack-mcp-server/connect-to-cursor/)

![Three checks for a Cursor to Build migration: verify the app identity, verify the run target, and check a teammate’s access.](img/cursor-slack-integration/migration-check.svg)

## Connect the Build app and choose a test repository

If you're starting fresh, open **Integrations** in the Grok Build dashboard, choose **Connect** next to Slack, and follow the prompts to install **Build** in the correct Slack workspace. Back in the dashboard, connect a repository provider if needed, pick a default repository, and review the usage-based billing and privacy settings before a run. Grok Build's setup calls for enabling usage-based pricing. Start with a low-risk test repository and the narrowest Git installation your team needs. Slack installation and Git repository access are separate. [Grok Build's Slack installation steps](https://docs.grok.com/build/agents-window/integrations/slack#installation) · [Cloud Agent repository access](https://docs.grok.com/build/agents-window/cloud-agent/security)

To follow up on a teammate's run, join the same Grok Build team and confirm you have your own access to the repository. If you belong to more than one paid team, choose **Grok Build Team** when you link your Slack account or change **Team for Slack Agents** in the Cloud Agents dashboard. By default a multiplayer run uses a team-owned service account for the machine, but each turn uses the sender's own tool connections, approvals and billing. Check **Team follow-ups** before assuming a teammate can steer a run. [Grok Build follow-up permissions](https://docs.grok.com/build/agents-window/integrations/slack#following-up-on-a-teammates-agent) · [Cloud Agent team settings](https://docs.grok.com/build/agents-window/cloud-agent/settings#team-follow-ups) · [Slack team settings](https://docs.grok.com/build/agents-window/integrations/slack#team-for-slack-agents)

### Decide who can start a run and who can see the result

Walk through 3 different checks with the people who will actually use the app. First, have a maintainer start the disposable repository check. Next, have a second authorized person open the run from their own account. Finally, ask someone who is allowed in the Slack pilot channel but doesn't have access to the test repo to check that channel, without giving them a repository link that contains confidential information. They may be able to read text already posted in Slack. That does not mean they can open the run or access the repo. Use harmless fixture content across all 3 checks. [Grok Build's multiplayer access announcement](https://prod.cursor.com/changelog/multiplayer-slack) · [Cloud Agent security](https://docs.grok.com/build/agents-window/cloud-agent/security)

If your team uses private repositories, have the repository owner review the connected provider and the approved project before using any real issue. Decide which channel can receive snippets, then keep the pilot in that channel. An agent's completion update and a manually pasted PR link can disclose different things. Do not waive repository checks because a Slack message is visible, and do not treat repository permissions as control over a message already in Slack. [Build's summary and preview settings](https://docs.grok.com/build/agents-window/integrations/slack#link-previews) · [Integration management for admins](https://docs.grok.com/build/agents-window/enterprise/model-and-integration-management)

## Choose a repository or environment and set the base branch

Use `repo=owner/repository` for a specific repo and `branch=branch-name` for the starting branch. If you omit the branch in settings, Grok Build uses the repository's default branch. For a task that needs the dependencies or repositories set up in a named Cloud Agent environment, use `env="Environment Name"`. If you supply both `env` and `repo`, the environment wins. You can combine an environment with a branch, for example `env=Platform branch=dev`. Give the agent the target explicitly for the first run, since recent agent activity, routing rules and channel defaults can otherwise influence the selection. [Slack options and precedence](https://docs.grok.com/build/agents-window/integrations/slack#options) · [Cloud environment setup](https://docs.grok.com/build/agents-window/cloud-agent/setup)

Pick the Build mention in Slack and enter the command as a normal message. The app ignores options inside Slack code blocks. Here is an unrun example for a harmless routing check. Replace the illustrative repo and branch before trying it.

```text
@Build repo=acme/slack-pilot branch=preview autopr=false
Read README.md and tell me the exact value after Pilot marker. Report
the repository and starting branch. Do not edit files or open a PR.
```

Before the test, put `Pilot marker: OAK-23` only on the pilot repo's preview branch. Put different harmless values on that repo's default branch and on the competing test repo. Expect `OAK-23`. A wrong value can distinguish a branch-selection problem from a repository-selection problem. Open the run and confirm its target and branch as well. If it returns the other value, rerun as a new top-level message with only `repo` and `branch` as target options. Leave out `env` and any instruction to use an environment. A reply in the existing run's thread may steer that agent instead of testing target selection again. A repeated repo name in the reply is not evidence that the file came from it. The `autopr=false` option disables automatic PR creation. It doesn't make a repository read-only or prevent the agent from making local edits. For a repeatable default, run `@Build settings` in a public channel. Grok Build says those channel defaults don't apply in private channels and explicit options override them. [Slack command parsing, PR options and channel settings](https://docs.grok.com/build/agents-window/integrations/slack)

### Make each failed marker tell you something

A simple fixture works better than a long code task. Put `OAK-23` in the preview branch of the intended test repository, `PINE-12` on its default branch, and `ASH-05` in the other test repository. Use the same path for all 3. If you see `PINE-12`, check branch selection before changing repository permissions. If you see `ASH-05`, look for an inherited repository or a named environment in the request. If the run can't find the file at all, inspect the target shown in the run before editing the fixture. The literal marker needn't appear in the Slack prompt. That way a plausible-looking answer cannot simply repeat it.

Now test a named environment separately, if your team uses one. Use the same read-only instruction, replace the repo option with the exact environment name, and pick a marker the maintainer knows is in the expected branch of that environment's source checkout. Record the repository, branch, environment, channel and run link. If you change 3 inputs between tests, a successful answer won't tell you which input fixed the problem. [Grok Build's named-environment options](https://docs.grok.com/build/agents-window/integrations/slack#options) · [Cloud environment setup](https://docs.grok.com/build/agents-window/cloud-agent/setup)

For your first real issue, use something bounded, such as correcting a label in a test fixture. Tell the agent the baseline behavior, permitted files and the one check that would tell a reviewer whether the label changed correctly. Ask the reviewer to compare the actual diff with the instruction, not just the completion summary. If you need a sample handoff, the [Slack coding agent guide](/guides/slack-coding-agent) walks through a separate issue-to-PR setup. If your workspace uses OpenAI instead, [set up the Codex Slack integration](/guides/codex-slack-integration) and test its different environment and requester checks.

![Three distinct markers show whether Build selected the intended preview branch, the default branch, or a different repository.](img/cursor-slack-integration/repo-marker.svg)

## Check the thread before assuming the app isn't replying

Look in the thread where you mentioned Build for the run status. The app can post an initial plan when it helps, and gives you a link to open the run. If it creates a PR, the completion notification can link to GitHub. To deliberately send updates elsewhere, use `channel=#eng-bots` for a channel both you and Build can access. That option is for the update destination, not the repository. [Grok Build status, handoff and channel option](https://docs.grok.com/build/agents-window/integrations/slack)

A new top-level DM starts a separate run. Replies in that DM thread can follow up without another mention. [Build status updates and DMs](https://docs.grok.com/build/agents-window/integrations/slack#direct-messages)

## Fix the point where the workflow stopped

| What you see                                             | Check next                                                                                                                                                                                                                                                                                               |
| -------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Build isn't in the mention picker                        | For a fresh install, confirm the Slack workspace and app installation. For a rename, first check whether the app appears as Build rather than Cursor. [Installation and rename](https://docs.grok.com/build/agents-window/integrations/slack#installation)                                               |
| The help command works, but no repository task starts    | Verify the linked team, repository provider and billing setup on the account used for the request. Reproduce in the pilot channel with the small marker, not a broad write request. [Slack setup and team selection](https://docs.grok.com/build/agents-window/integrations/slack#team-for-slack-agents) |
| Adding a repo option didn't change the target            | Remove the environment option for the repo-only test and make sure the target options are normal Slack text, not in a code block. Begin with a new top-level message rather than reusing a run. [Command and option precedence](https://docs.grok.com/build/agents-window/integrations/slack#options)    |
| A maintainer can steer the run but a teammate cannot     | Confirm the teammate's account is in the right team and has its own repository access. Check the team's follow-up and reply settings before changing channel permissions. [Team follow-ups](https://docs.grok.com/build/agents-window/integrations/slack#following-up-on-a-teammates-agent)              |
| The run exists, but an update didn't land where expected | Compare the Slack thread where the run began with the requested update channel. Verify channel access for Build and the requester before using a different destination. [Slack options and updates](https://docs.grok.com/build/agents-window/integrations/slack#options)                                |

Before rollout, have a maintainer and one other regular user reproduce the repo marker check. Save the original Slack thread and cloud run link together. Record who controls the team selection, repository integration and channel settings. If it later fails, revert the last setup change and repeat the same small test. Don't change all 3 settings to solve a problem you haven't located yet.

If the team just needs GitHub notifications, set up the [native GitHub Slack integration](/guides/slack-github-integration) rather than turning a routine alert into a code run.

## FAQ

### Why did @Cursor stop responding, or why won't Build follow the thread?

Use `@Build` for the initial request. For an existing run, check the team's **Reply mode** and **Team follow-ups**. **Mentions only** ignores plain replies but accepts mentions and answers to a question the agent asked in that thread, subject to follow-up access. Run `@Build help` to see whether the intended app can respond before reinstalling anything. [Build command and follow-up documentation](https://docs.grok.com/build/agents-window/integrations/slack)

### Does Switch repository move my branch to the other repo?

No. Grok Build says **Switch repository** starts a new agent with the same request on the other target's default branch. The first run's edits, branch and PR stay with the original repo. [Grok Build's agent controls](https://docs.grok.com/build/agents-window/integrations/slack#managing-agents)

### Can people in an external Slack channel see code from a Build run?

They can see what the app posts to that channel. Grok Build says agent summaries and diff images can include file paths or code snippets, and it has a separate setting for displaying summaries in conversations with external people. The link previews for links you post are another setting. Check both before using Build in Slack Connect. Neither setting grants access to the repository or permission to launch a run. [Grok Build's external summary setting](https://docs.grok.com/build/agents-window/integrations/slack#display-agent-summary-in-external-channels) · [Link preview settings](https://docs.grok.com/build/agents-window/integrations/slack#link-previews)

### Is this the Slack MCP plugin for Cursor?

No. Slack's MCP plugin connects the coding client to Slack as a tool. The native Build app described here starts a Cloud Agent when you ask from Slack. Test that separate direction before connecting both tools to the same workflow. [Slack's Cursor connector guide](https://docs.slack.dev/ai/slack-mcp-server/connect-to-cursor/)
