# Notion Slack integration for message capture, tasks, and alerts

Connect Notion and Slack from **Settings → Notifications → Slack notifications → Add new account** in Notion. In Slack, use **Send to Notion** when you want to keep a message in a database, or **Create task in Notion** when someone takes on a piece of work. To send updates in the other direction, create a database automation that posts to Slack when a specific event happens in Notion. [Notion's Slack integration guide](https://www.notion.com/help/slack)

Start with a small internal pilot. Give feedback one home, give assigned work a project, and pick a Slack channel whose members can act on the alerts. With those 3 destinations decided up front, you can tell whether a failed handoff started with the wrong database, a missing owner, or a Slack alert that went to the wrong people.

## Choose what you want to move between Slack and Notion

| What you need                                  | What to use                                                          | What to verify                                                                                                                                                      |
| ---------------------------------------------- | -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Keep a customer question, idea, or decision    | **Send to Notion** on the source message                             | Open the resulting database page and check the title and properties. [Message capture](https://www.notion.com/help/slack#send-a-slack-message-to-a-notion-database) |
| Give someone an agreed piece of work           | **Create task in Notion** on the message that records the commitment | Confirm the project, owner, and due date against the agreement in Slack. [Task creation](https://www.notion.com/help/slack#file-a-notion-task-in-slack)             |
| Give Notion readers the original Slack context | Paste the Slack message link and select **Paste as preview**         | Open the link as a teammate who will need to read the conversation. [Slack previews in Notion](https://www.notion.com/help/slack#preview-slack-messages-in-notion)  |
| Tell a group when work is ready for them       | Notion automation with **Send Slack notification to…**               | Change a test item and check which message the channel receives. [Channel notifications](https://www.notion.com/help/slack#slack-automation-actions)                |
| Receive Notion mentions yourself               | Personal **Slack notifications** in Notion                           | Ask a teammate to mention you on a test page and check your own Slack. [Personal notifications](https://www.notion.com/help/slack#get-notifications-in-slack)       |

![A Slack conversation can send a question to a Notion feedback database or an agreed action to a Notion project. A separate status change sends an alert to the Slack review channel.](img/notion-slack-integration/capture-and-notify.svg)

## Connect the right workspaces and check access

1. Open the intended Notion workspace. Go to **Settings → Notifications → Slack notifications → Add new account** and check the Slack workspace name on the authorization screen before accepting. If your Slack workspace restricts app installation, use its app request process. A Notion Enterprise admin can also restrict who installs the Slack integration, so check both sides if approval in Slack leaves you blocked. [Notion setup and admin FAQ](https://www.notion.com/help/slack) · [Slack app requests](https://slack.com/help/articles/202035138-Add-apps-to-your-Slack-workspace)
2. Ask the person who will file the first item to connect their own account. An unfurled Notion link in Slack can become visible once someone else connects. To use the integration themselves, teammates still connect individually. Open the intended database from a known link and confirm that the pilot participant can add a test page there. [Notion's connection FAQ](https://www.notion.com/help/slack) · [Notion sharing permissions](https://www.notion.com/help/sharing-and-permissions)
3. Pick one Slack channel for test messages and another destination only if a different team needs the alerts. Record the database link, project link, and channel name in a short pilot note. Check who can read the Slack channel and who can open the Notion page using a teammate's ordinary access. Notion can prompt the sharer to grant access or remove a preview when some channel members can't open the original page. [Notion's page sharing FAQ](https://www.notion.com/help/slack) · [Sharing a page link](https://www.notion.com/help/share-your-work)

## Save a Slack message to a database or create a task

Open the Slack message's **More actions** menu and choose **Send to Notion**. Look under **More message shortcuts** if the option isn't immediately visible. Search for the destination database or paste its link, give the page a short descriptive title, and use **Add property** for fields the team will use in triage. If you have a dedicated feedback view, paste the **view link** into the prompt to prefill properties, then read the values before you save. Use the resulting page to check both the underlying database and the properties that determine whether it appears in the view. [Notion's message capture steps and view FAQ](https://www.notion.com/help/slack)

When a teammate accepts an action, open the relevant Slack message and choose **Create task in Notion**. Select the intended project and give the task a name that says what the assignee will do. Fill in the assignee, status, due date, and description from the agreement. At the channel level, `/notion create` opens database item creation and `/notion task` opens task creation. Inside a thread, use the action on the specific reply because the slash commands are channel-only. Both forms have a **Confirm page creation publicly** option. Use it when the conversation needs a receipt for the new work. [Notion's message and task shortcuts](https://www.notion.com/help/slack#send-a-slack-message-to-a-notion-database)

### Worked example with synthetic export feedback

In `#support-intake-test`, someone asks, “Can the CSV export use the same date range as the dashboard?” Send the message to a **Product feedback** database through the **Exports** view. Use `CSV export should follow the dashboard date range` as the title and verify `Area = Exports`, `State = New`, and an empty owner. Add the source message URL to a **Slack source** field if your team uses one. Record the customer question in your own words so a reviewer can triage it from Notion. [Notion's database properties and view capture](https://www.notion.com/help/slack#send-a-slack-message-to-a-notion-database)

Later, Maya replies, “I'll check this against the test data by Thursday.” Create `Compare dashboard and CSV export date ranges` from that reply in the **Reporting** project with Maya as assignee and the date that corresponds to Thursday. Put the test conditions in the task description. For example, the synthetic report shows 3 events from December 1 through 3, 2026, and the CSV should contain the same 3. Link the feedback record and name who will report the answer in Slack. The feedback page holds the request and its context. The project task holds the investigation and its owner. [Notion's task fields](https://www.notion.com/help/slack#file-a-notion-task-in-slack)

Use the source message URL to check whether a teammate has already filed it. If 2 conversations describe the same request, record the second source on the existing feedback page when it adds evidence. Before retrying a save after a quiet or ambiguous response, search the target database by title or source URL. That keeps a Slack confirmation problem from becoming a duplicate-record problem.

When a long thread mixes suggestions with actual commitments, gather the decisions before creating tasks. Carl is an open source Slack agent you can ask for a recap in the same thread. Try `@Carl list the decisions and accepted actions in this thread. Include owners and due dates only where someone agreed to them.` Check the recap against the source replies, then use the Notion shortcut on the message that records the agreement. [Carl's documented Slack thread workflow](https://github.com/hirecarl/carl/blob/893758967250af843ee5437c34b73ae451cc3761/README.md#what-carl-does) · [Carl's live site](https://hirecarl.com)

## Set up a channel alert for one meaningful change

Decide who is supposed to respond. In the export example, reviewers need to know when data is ready to check. Watching every edit would also send them title fixes, date corrections, and notes that need no response. Start with a single value change.

1. Open the pilot database with **Full Access**. Open **Automations → New automation** and select `Property edited`. A dedicated **Review state** select property is easy to test. Use **is set to** `Ready for review` where available. Start with the entire pilot database, or pick a view that still includes the page after the property changes. [Automation setup and triggers](https://www.notion.com/help/database-automations) · [Notion permissions FAQ](https://www.notion.com/help/slack)
2. Add **Send Slack notification to…** and select `#reporting-review-test`. Use a short message such as `Export check ready. Open the task and compare the result with the expected rows.` Add a link or page reference through the notification editor where appropriate. Leave customer details on the task and confirm that the people who need the record can open it. This automation action targets a Slack channel. The picker excludes private DMs. [Notion's Slack action and message options](https://www.notion.com/help/slack#slack-automation-actions)
3. Change the task description first. Expect no channel message. Then change **Review state** from `Working` to `Ready for review` and expect 1 message in the test channel. Have a reviewer use the link to open the task. Record the starting state, edit, time, and destination so you can repeat the test on the production route later. [Notion's trigger and troubleshooting guide](https://www.notion.com/help/database-automations)

![The export task stays in Working after a description edit and produces no alert. Setting Review state to Ready for review produces one channel message, provided the edited item still matches the automation's view.](img/notion-slack-integration/test-the-review-alert.svg)

If you only want a nudge about your own Notion mentions, select the connected Slack workspace under **Settings → Notifications** and keep mentions enabled with **Activity in your workspace** off. When you need the broader activity feed, the latter setting also covers events such as comments on pages you own and requests to access those pages. Test a mention and a channel alert separately so you can identify the setting responsible for each message. [Notion's personal notification settings](https://www.notion.com/help/slack#get-notifications-in-slack)

## Troubleshoot with the exact message or row that failed

| What you see                                                 | Check this first                                                                                                                                                                                                                                                                         |
| ------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A colleague sees previews but has no capture shortcut        | Confirm they connected their own account to the correct workspace and check **More message shortcuts** on the source message. [Notion's connection and shortcut help](https://www.notion.com/help/slack)                                                                                 |
| The new row is missing from the team view                    | Search the unfiltered database first. If the row exists, compare its properties to the view filters and verify you pasted the intended view link. [Notion's view capture FAQ](https://www.notion.com/help/slack)                                                                         |
| Manual changes alert Slack, but an automatic update is quiet | A database automation cannot trigger another database automation. Where practical, add the Slack action to the original rule. Notion documents button actions as able to trigger a database automation. [Notion's trigger limitations](https://www.notion.com/help/database-automations) |
| The alert stops when a row moves to `Ready for review`       | Check whether the automation watches a `Working` view that excludes the row as soon as the value changes. The row must still match the view at trigger time. [Notion's filtered view FAQ](https://www.notion.com/help/database-automations)                                              |
| A previously working rule is quiet for everyone              | Check whether the rule paused after a Slack authentication error. Fix the connection if prompted, toggle the rule back to **Active**, and repeat the same test. [Notion's recovery instructions](https://www.notion.com/help/database-automations)                                       |

When the rule combines multiple **is edited** triggers that must all occur, Notion documents a window of about 3 seconds. A workflow in which one person adds an owner and another later changes the review state can therefore miss the notification. Give the team a single explicit review step after required fields are filled and test the actual action order. [Notion's multi-trigger behavior](https://www.notion.com/help/database-automations)

## Decide when to roll it out

Try the workflow with 2 people for a week. A pilot is ready to expand when both can file a synthetic request in the correct database, the assignee can find the task without asking for the link, and the review alert fires once on the intended change. Have a reviewer check the visibility of both the posted text and the linked page. If a reader lacks access, agree who should review the task before sharing a preview or granting access from Slack. [Notion's link permissions FAQ](https://www.notion.com/help/slack)

Keep a note with the database URL, the watched property and value, the channel, and the person who created the rule. Notion says only the creator can edit a Slack notification automation, and the rules are managed in their individual databases. If that person is changing roles, plan a handoff while they can still help verify a replacement. Run one fresh test and check for duplicate alerts before expanding to another team. [Notion's automation editing permissions](https://www.notion.com/help/database-automations) · [Where to manage notifications](https://www.notion.com/help/slack)

To compare which people see previews versus source documents, use the [Google Drive access test](/guides/google-drive-slack-integration). For new entries that must collect consistent fields in Slack first, use a [Workflow Builder form](/guides/slack-workflow-builder-form).

Use the [Slack thread summary checklist](/guides/slack-thread-summary) when a long conversation needs a clear decision before someone files a Notion task.

## FAQ

### Can a Free Notion workspace send database alerts to Slack?

Notion's database automation guide says Free workspaces can create Slack notification automations in its permissions section. The action list on that same page lists Plus, Business, and Enterprise, and the Slack integration guide calls Slack automation actions paid. Check for the action with Full Access in the actual database, then trigger a test notification before planning around it. [Database automation guide](https://www.notion.com/help/database-automations) · [Slack action plan note](https://www.notion.com/help/slack#slack-automation-actions)

### Does sharing a Notion link in Slack grant page access?

Page access follows Notion's sharing settings. Slack can show a preview and prompt the sharer to grant access when some members lack it. Verify the destination page with a teammate account when opening the link is part of the workflow. [Notion link and access FAQ](https://www.notion.com/help/slack) · [How Notion page links work](https://www.notion.com/help/share-your-work)

### Why didn't the rest of the Slack channel see a confirmation?

The capture form has a **Confirm page creation publicly** checkbox. Look in the target database first to find out if the save worked. Share the existing page if the conversation needs a receipt and its audience should have access. [Notion's message capture and task forms](https://www.notion.com/help/slack#send-a-slack-message-to-a-notion-database)

### Do I need the Notion AI Connector to save a Slack message?

The native message and task shortcuts handle capture. The **Notion AI Connector for Slack** is a separate setup for finding Slack context from inside Notion AI. Notion lists Business and Enterprise and documents owner permissions for that setup. [Native capture](https://www.notion.com/help/slack#send-a-slack-message-to-a-notion-database) · [Notion AI Connector setup](https://www.notion.com/help/notion-ai-connectors-for-slack)
