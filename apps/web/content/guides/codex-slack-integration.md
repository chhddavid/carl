# Set up the Codex Slack integration for repository work

Start new Slack requests with **`@ChatGPT`** after your workspace admin enables the app. That's OpenAI's current path for teams that previously tagged `@Codex`. First check whether the app answers in your channel. Then check whether it can start a **separate Codex Cloud task**. A chat answer proves Slack can reach the app, not that it can read a repository. The coding path needs an eligible environment with a published version shared with the workspace. [OpenAI's migration and Slack request guide](https://learn.chatgpt.com/docs/third-party/slack#move-to-the-chatgpt-app)

## Choose between a Slack answer and a repository task

Use the smallest request that proves the setup you actually need. If the team only wants to turn a channel discussion into a handoff, ask for a summary. If you want a file or test result from a repository, check for a distinct Cloud task. Set up the second path only for the teams that need it. OpenAI introduced the managed Slack and Teams surfaces at DevDay 2026. Administrators configure the conversations and tools available to each deployment. [DevDay announcement](https://learn.chatgpt.com/docs/whats-new/devday-2026#chatgpt-in-slack-and-teams) · [Slack request and delegation guide](https://learn.chatgpt.com/docs/third-party/slack)

| What the team asks for                                   | What proves it worked                                                           | Who owns the next check                                             |
| -------------------------------------------------------- | ------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| Summarize a fictional release note already in the thread | The reply identifies the 2 details in the test message                          | Slack or ChatGPT admin if the app never responds                    |
| Use an approved shared service from Slack                | The response reads the approved fixture through the intended connection         | The shared connection owner if the wrong account or fixture appears |
| Read a file that exists only in a test repo              | A distinct Cloud run shows the right environment and retrieves the exact marker | Environment manager for selection, repo owner for source access     |
| Change a test file or propose a patch                    | The reviewer opens the run and verifies the actual diff and check results       | The requester and code reviewer                                     |

The shared Slack surface uses its configured conversation context and service connections. A repository task uses the requesting account. Those paths can have different access even in the same Slack thread. Keep the fixtures separate so a plausible shared answer cannot pass the repository test. [OpenAI's shared access model](https://learn.chatgpt.com/docs/enterprise/chatgpt-slack-and-teams#how-access-works) · [Codex Cloud identity and access](https://learn.chatgpt.com/docs/third-party/slack#run-repository-work-in-codex-cloud)

![Three checks distinguish a normal Slack response from a separate Cloud run: conversation access, a shared environment, and the repository marker in the actual run.](img/codex-slack-integration/surface-or-cloud.svg)

## Enable the Slack surface before testing Cloud

1. A ChatGPT workspace owner or admin selects the workspace in the OpenAI admin console, opens **Agents**, and connects Slack. A Slack owner or authorized app manager approves the workspace permissions. If the ChatGPT app is already installed, the Slack admin must approve additional app permissions to use the new experience.
2. Create a surface for the right Slack workspace. For a channel pilot, use **Selected channels only** and add the approved test channel. In Enterprise Grid, configure a surface for each connected workspace. Channel selection does not block direct messages.
3. In the approved internal channel, ask `@ChatGPT` to summarize a short fictional release note. Check a permitted DM and an excluded test channel with the same harmless content. Verify which responses a teammate can see and where they can follow a linked task. A Slack reply does not give the channel access to the underlying task. OpenAI doesn't support Cloud delegation in Slack Connect channels shared with another organization. [OpenAI's Slack admin setup](https://help.openai.com/en/articles/20001538-setting-up-and-managing-chatgpt-in-slack-and-microsoft-teams) · [Slack delegation limitations](https://learn.chatgpt.com/docs/third-party/slack)

### Make failures comparable across channels

Use a short note such as “Version R17 goes out on Tuesday. Riley owns the handoff.” In the approved channel, check that the reply identifies Tuesday and Riley. Use a separate dummy note with different details in the excluded channel and approved DM. The excluded channel should not behave like the selected channel, while a DM is subject to its own availability. Don't put real release information in an excluded channel just to see if setup works. Record the request time, workspace, conversation type, and whether you saw a reply or account prompt. [OpenAI's workspace validation](https://learn.chatgpt.com/docs/enterprise/chatgpt-slack-and-teams#validate-setup)

An approved shared connection is a separate choice. Begin the test without requesting any connected app action. If you later enable a connection, use an approved fixture and have its owner check which identity reads it. Compare who can use the Slack surface with who can access that same service directly. Don't infer personal access based on a response produced through a shared connection. If the two audiences differ, decide which data can safely appear in the channel before adding any sensitive sources. [OpenAI's shared connection guide](https://learn.chatgpt.com/docs/enterprise/shared-connections)

## Publish the environment and check which account does the work

This walkthrough assumes an Enterprise workspace where Cloud delegation is available. Enable Codex Cloud for Slack in that workspace. Prepare and test an environment for the intended repository, publish it, and share it with the workspace. If your workspace uses role-based access control for Codex Cloud, grant **Use Codex in the cloud** to the Slack deployment's service account and the people who will request repository work. Use **Manage workspace environments** for people who need to manage shared environments. [OpenAI's role controls](https://learn.chatgpt.com/docs/enterprise/roles-and-workspace-permissions#review-codex-cloud-access-and-environment-administration) In environment settings, choose the intended repository, publish the tested configuration, and share it with the workspace. Use a disposable private repository for the access check. [OpenAI's Codex Cloud delegation setup](https://learn.chatgpt.com/docs/enterprise/chatgpt-slack-and-teams#enable-codex-cloud-for-slack) · [Cloud environment setup](https://learn.chatgpt.com/docs/environments/cloud-environments)

There are 2 identities to check. The deployment's service account helps find environments. The separate coding task runs as the requester, who needs access to the chosen environment and any repository that requires authentication. The service account doesn't need GitHub access for this flow. Giving it access won't fix a requester's missing repository permission. [OpenAI's delegation identity and access guidance](https://learn.chatgpt.com/docs/enterprise/chatgpt-slack-and-teams#enable-codex-cloud-for-slack)

### Check the published setup, not just the saved settings

In the environment configuration, choose the workspace under **Privacy → Who can use**, and publish the prepared setup. If you are fixing an existing setup, republish after you have prepared and tested the change. Test the updated version in a new task. An existing task has its own files and state, so a response from that task cannot validate the new version. [Sharing an environment](https://learn.chatgpt.com/docs/environments/cloud-environments#share-within-an-enterprise-workspace) · [Environment update troubleshooting](https://learn.chatgpt.com/docs/environments/cloud-environments#an-environment-or-its-updates-arent-available-for-a-task)

Before sharing, check the selected repos, prepared files and any values owned by the environment. The workspace share does not copy a teammate's personal credentials or grant repository access, but an environment can have its own access to services. A fixture embedded in a setup file or reachable under a shared credential ruins this particular repository test. Use a disposable repo and place the marker in the ordinary source checkout, not in reusable prepared files. If you need access to a package registry for another job, add and verify it after the first repository test rather than introducing a second source of failure. [OpenAI's workspace sharing and environment-owned access](https://learn.chatgpt.com/docs/environments/cloud-environments#share-within-an-enterprise-workspace)

## Test which repository was selected before requesting a change

After publishing, commit a harmless marker such as `DEMO-REGION-42` in `fixtures/region.txt` in the disposable test repository. This keeps the marker out of the published snapshot. Keep it out of Slack, the prompt and the environment's prepared files. Don't give the environment a shared credential to the test repo. That's important if you're checking whether two members can read it under their own permissions. The test below is proposed, not run.

```text
@ChatGPT use the workspace-shared Cloud environment for demo-org/release-demo.
Read fixtures/region.txt. Tell me the exact value and file path in this
thread. Don't change any files, open a pull request, or post elsewhere.
```

If Slack asks you to connect your account, use the account for the workspace you're testing, then retry in the original thread. Have a person with repository access verify the Cloud task's environment, file path and exact marker independently. Where shown, **Follow along** opens the run from the requester's account.

First have the second teammate run a read-only Cloud task with an approved disposable repository they can access. Then, in a separate approved conversation, have the same teammate name the same published environment and excluded repository the authorized requester used. Check the choice before approving if Slack shows an environment picker. If the environment is unavailable to that teammate, or the task gives no repository-specific denial, record the boundary as unresolved. An inability to start a Cloud task does not prove the repository denied access. Check that the task doesn't return the repo marker or act on the repo. Don't use the first test thread for this control. The answer would already be in the conversation even if the second person couldn't read the repository. [OpenAI's task controls and visibility](https://learn.chatgpt.com/docs/third-party/slack#run-repository-work-in-codex-cloud) · [OpenAI's admin validation guidance](https://learn.chatgpt.com/docs/enterprise/chatgpt-slack-and-teams#validate-setup)

### Record the result for each person and destination

| Run                                                             | Evidence to record                                                                             | What it tells you                                                                                                   |
| --------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| Authorized requester with the target repository                 | Original Slack message, actual Cloud task link, environment name, path and exact fixture value | Confirms an authorized task using the target repo, if all 5 match                                                   |
| Second requester with an approved control repository            | Second run link and a different known marker                                                   | Confirms that this teammate can start Cloud work before checking their excluded repository                          |
| Same second requester with the excluded repository              | Separate run or refusal, where the flow stopped, and whether any marker text appeared          | Distinguishes a repository boundary from a different problem, such as a missing environment or disabled task access |
| Participant who can read the thread but didn't request the task | Which parts of the Slack reply are visible and whether the reviewed task location opens        | Distinguishes a channel disclosure from access to the underlying task                                               |

For a wrong environment, stop before approving a write. Start a new conversation and name the desired repository and environment. If the task already ran, preserve the original thread and run link, then check what it actually read or changed before retrying. When you need a follow-up on the same task, return to its original thread with the same connected account. [OpenAI's approval and follow-up controls](https://learn.chatgpt.com/docs/third-party/slack#review-approvals-and-results)

## Recover the failed step, not the whole installation

| What you see                                               | Check first                                                                                                                                                                                                                                                                                                                            |
| ---------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| No response to the plain message                           | Confirm app approval, the Slack workspace, the selected channel and the explicit `@ChatGPT` mention.                                                                                                                                                                                                                                   |
| A chat reply but no Cloud task                             | Confirm delegation is enabled. Ask the environment manager to verify that the version you tested was published and shared with this ChatGPT workspace, rather than just saved. If it is visible to one requester but not another, compare the two accounts' environment access and Cloud roles before changing repository permissions. |
| An approval card names the wrong assignment or environment | Deny that card and start a new conversation naming the intended repository and shared environment. Check that the requester can access both before approving a task.                                                                                                                                                                   |
| A teammate's follow-up doesn't continue the task           | Related requests in the same thread can continue the task when they use the same connected account. Don't assume another person has taken over.                                                                                                                                                                                        |

A private approval card doesn't make the returned channel response private. Review answers and any later code changes in the source repository before acting on them. If the deciding factor is running the agent in your own Cloudflare account, see the separate [Carl issue-to-PR workflow](/guides/slack-coding-agent). [OpenAI's Slack troubleshooting and access limits](https://learn.chatgpt.com/docs/third-party/slack)

![The Slack service account finds environments, the requester runs the repo task, and channel members can see the Slack response without necessarily accessing the actual task.](img/codex-slack-integration/whose-access.svg)

## Finish the pilot before you expand access

Confirm 4 things with evidence. Slack responds in the allowed place. The person asking for repository work can start a separate task. An authorized requester sees the exact fixture and can open the run. The reply shown in Slack contains only information that fits the audience there. A negative access result is useful only if you can explain which boundary produced it.

Choose 1 code reviewer and 1 environment maintainer for the pilot. For the first actual change after the read check, keep the request small. Name the expected behavior and the relevant test, then inspect the diff and run results before taking action. Save the original Slack permalink next to the repository issue or test notes so that the next reviewer doesn't need to reconstruct what was requested.

For a different hosted coding app, compare the [Cursor to Grok Build migration](/guides/cursor-slack-integration). If you only need PR updates or issue creation, see the [native GitHub Slack setup](/guides/slack-github-integration) before enabling repository work.

## FAQ

### Why does Slack say there is no eligible Cloud environment?

Check it was published, shared with the current workspace, and usable by the account running the task. Confirm that the intended repository is in the environment and that the requester can authenticate to it. A personal environment won't appear. [OpenAI's Cloud environment troubleshooting](https://learn.chatgpt.com/docs/third-party/slack#tips-and-troubleshooting)

### Does the Slack plugin in Codex start this type of task?

That's the other direction. The Slack plugin gives a supported ChatGPT or Codex surface tools for working with Slack. This workflow starts from `@ChatGPT` in Slack and delegates repository work to a shared Codex Cloud environment. [OpenAI's plugin overview](https://learn.chatgpt.com/docs/plugins) · [Use ChatGPT in Slack](https://learn.chatgpt.com/docs/third-party/slack)

### Can another member use Follow along or continue my task?

A channel reply doesn't grant task access. **Follow along** and **Cancel** are for the requester when the deployment shows them. Related prompts using the same execution account can continue a task; a different account may start a separate one. [OpenAI's Slack task controls](https://learn.chatgpt.com/docs/third-party/slack#run-repository-work-in-codex-cloud)
