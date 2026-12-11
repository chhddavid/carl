# Linear Slack integration: how to create issues and sync threads

Connect Linear to Slack if you want to file an issue where someone reports it. When you need the reporter to answer questions or know when the issue closes, create a **synced thread**. When the issue already exists and you just need to record another report, **link the message**. A third option, a **channel notification**, tells a wider audience about changes without connecting anyone's conversation. You can use all 3, but each serves a different purpose. [Linear's Slack integration guide](https://linear.app/docs/slack)

Start with 1 reporting channel and 1 test issue. It is easier to troubleshoot a missing reply when you are watching the original Slack thread and a single Linear issue than when every status change is also posting to Slack.

## 1. Connect the right workspace

In Linear, go to **Settings → Integrations → Slack**. A Linear workspace admin can connect Slack, or a workspace owner on Enterprise. On Slack's authorization screen, check the workspace name before accepting. If your organization manages Slack app approvals centrally, have the appropriate Slack admin handle that step. Then return to Linear and verify that the intended Slack workspace appears under connected workspaces. Linear supports connecting multiple Slack workspaces on Enterprise. [Linear's connection instructions](https://linear.app/docs/slack#configure)

Choose a channel for the pilot, such as `#reporting-bugs`, and the Linear team that will own the reports. Write down who can read each side before inviting the app. A private Slack channel and a private Linear team are separate boundaries. If you connect conversations between them, the people on one side may see what gets posted from the other. For thread sync in a private Slack channel, ask someone with the right access to run `/invite @Linear` there. The standard thread-sync feature does not work in Slack DMs. [Linear's thread sync requirements](https://linear.app/docs/slack#sync-threads)

If Slack reports missing permissions after installation, review Linear's optional permissions in Slack app management and approve the ones needed for the workflow. Then reauthorize or reconnect from Linear's Slack settings. Otherwise, the existing authorization will not pick up the change. Test the original action again after reauthorizing. [Linear's missing-permission guide](https://linear.app/docs/slack#approve-missing-slack-permissions)

## 2. File the issue from the original Slack message

Open the report's **More actions** menu in Slack and find **Connect to apps → Create new issue…** for Linear. Pick the Linear team before editing the description, since a team default may populate the description. Check the title, expected behavior, actual behavior, and any sensitive details before submitting. If the reporter should receive replies in Slack, choose thread sync when creating the issue and check that Linear is available in that channel. [Issue creation](https://linear.app/docs/slack#create-issues-with-message-actions) · [Thread sync](https://linear.app/docs/slack#sync-threads)

For repeat reports, make a short issue template. Start with **Where did it happen?**, **What happened?**, and **What did you expect?** Add a field only if triage uses the answer to reproduce, route, or prioritize the report. Admins can expose up to 10 templates to the standard Slack integration. Templates from private Linear teams aren't available through that route. [Linear's Slack template instructions](https://linear.app/docs/slack#use-templates)

You can also ask `@Linear` to file an issue using the conversation. The shortcut is a good starting point when you want to inspect the fields before creating anything. If you use the mention, name the destination team and check where the issue landed before telling the reporter it is with the right people. [Linear Agent for Slack](https://linear.app/docs/slack#linear-agent-for-slack)

## 3. Decide what should cross into Slack

| If you need to…                                               | Choose                                           | What happens next                                                                                                                                                                                                          |
| ------------------------------------------------------------- | ------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Keep the reporter in the conversation about a new issue       | Create the issue with a synced thread            | Replies move both ways between the Slack and Linear threads. Slack also gets completion, cancellation, and duplicate updates. [Sync threads](https://linear.app/docs/slack#sync-threads)                                   |
| Keep a second report attached to an existing issue            | Attach the Slack message permalink in Linear     | This preserves a reference. It does not mirror later replies or send a closing update to that Slack thread. [Link existing issues](https://linear.app/docs/slack#add-slack-messages-to-existing-issues)                    |
| Let people without Linear accounts submit requests themselves | Linear Asks on Business or Enterprise            | In a configured intake channel, requests become Linear issues with a synced conversation. Plan and channel settings affect what intake methods are available. [Asks with Slack](https://linear.app/docs/linear-asks-slack) |
| Update a whole project or triage channel                      | Project notification or custom view subscription | Selected activity goes to the channel as updates. It does not sync the original report. [Notifications](https://linear.app/docs/slack#notifications)                                                                       |

![Decision tree starting from a Slack report. When the reporter needs follow-up, create an issue with thread sync. If the issue already exists and you only need context, link the message. If a team needs broad updates, subscribe its channel separately.](img/linear-slack-integration/route-the-report.svg)

A permalink attachment is useful when triage finds a duplicate, but it will not answer the reporter. Agree who will return to that Slack thread. When you do want to sync another Slack thread to an existing issue, Linear documents an option in its rich issue preview and an explicit API option. [Rich issue previews](https://linear.app/docs/slack#rich-unfurls-and-issue-actions) · [API FAQ](https://linear.app/docs/slack#faq)

### Set up Linear Asks only if you need separate intake

If support staff regularly need a Linear user to file on their behalf, test Asks in a single intake channel. In Linear, open **Settings → Features → Asks**, add Slack intake, and authorize the workspace. Connect the destination Linear team to the chosen channel and invite `@Linear Asks` to it. Then ask a teammate without a Linear account to submit a harmless request through an enabled method. Check that the request reaches the right team and that the teammate can see a reply in Slack. Auto-creating an issue from every message is an Enterprise option for individually configured public channels. Leave it off unless the channel is meant only for requests. [Linear's Asks setup and intake options](https://linear.app/docs/linear-asks-slack)

## Worked example: an export drops the last day

Suppose a support teammate reports that a CSV export set to December 1 through 3 contains only December 1 and 2. Use synthetic data for this test. Pick a report with a known row on December 3 so it is clear what should be in the file. The result below is a walkthrough of what you should observe, not a live test.

1. In `#reporting-bugs`, post a report that names the report and date range. From the message, create **CSV export omits the final day of a custom date range** in the team responsible for reporting. Put the date range and expected row in the issue description, and enable thread sync.
2. In the Slack thread, have the reporter reply `CONTROL A: Last row should be December 3.` Look for that line in the synced comment thread in Linear. Then reply from that same Linear thread with `CONTROL A: Reproduced with the test account.` Verify it appears back in the original Slack thread. A successful test demonstrates both directions, not just issue creation.
3. Post a second Slack report about the same test data. Copy its Slack permalink and add it as an attachment to the Linear issue you just made. Reply `CONTROL B: Another report of the same export.` That reply should stay in Slack. The second message is attached as context, not as a second synced thread.
4. Complete the synthetic issue. The first Slack thread should get a closing update. The second should not get that update through the link-only action. If this were a real case and the second reporter was waiting, triage would follow up directly. [Synced threads](https://linear.app/docs/slack#sync-threads) · [Link-only behavior](https://linear.app/docs/slack#add-slack-messages-to-existing-issues)

![Two test paths for the same CSV export issue. Control A sends replies in both directions and reports closure to Slack. Control B attaches the Slack message, but replies and closure updates do not follow.](img/linear-slack-integration/export-test.svg)

Write down what you observed alongside the issue ID, channel name, and the 2 message links. If a reply fails on one side, those details make it easier to inspect the specific thread instead of assuming the workspace connection is broken.

## Send fewer notifications to Slack

For a single project, use the bell on its Linear page to connect a Slack channel and choose the relevant activity. Do the same from the initiative page for an initiative. Use the team's Slack notification settings when a channel actually needs a whole team's activity. For a narrower feed, open a custom view's menu, configure Slack notifications, and choose whether to notify when an issue enters the view, is completed or canceled, or both. Personal notifications arrive separately in a Slack DM from Linear. [Linear's notification setup](https://linear.app/docs/slack#notifications)

For reporting bugs, keep the original conversation in `#reporting-bugs` and start with project notifications in the project channel. Set up a custom view alert only if it answers a distinct question, such as which new export bugs need review. Avoid forwarding the same issue activity from the team, project, and view to one channel. After a few days, ask the person on triage which messages led them to do something. Turn off feeds they aren't using.

Before connecting a channel, assume its members can see what the feed posts even if they don't belong to the Linear workspace. A link preview, or unfurl, follows different rules. Links associated with private Linear teams don't unfurl, but that is not a safeguard against sharing information through a synced reply or a notification. Linear's optional automatic project-channel creation opens public Slack channels, so review that setting if private project discussions are the norm. [Notification visibility](https://linear.app/docs/slack#faq) · [Link previews](https://linear.app/docs/slack#rich-unfurls-and-issue-actions) · [Project channels](https://linear.app/docs/slack#project-slack-channels)

## Troubleshoot before reconnecting everything

| Symptom                                                          | First check                                                                                                                                                                                                                                                         |
| ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The message action isn't available                               | Check that the ordinary Linear app is connected to this Slack workspace and the person creating the issue has a Linear account. Linear also excludes Slack guests from the standard integration. [Linear's FAQ](https://linear.app/docs/slack#faq)                  |
| An issue exists, but replies stay in Slack                       | Confirm you enabled sync rather than just adding a Slack message link. Test inside the original thread and confirm the app was invited if the channel is private. [Thread sync](https://linear.app/docs/slack#sync-threads)                                         |
| An issue link has a blank or missing preview                     | Test a link from an approved public Linear team. Check that unfurls are enabled in Linear and that Slack's **Messages & media** preferences permit linked website text previews. [Unfurl troubleshooting](https://linear.app/docs/slack#slack-preferences)          |
| An approved permission still seems unavailable                   | Reauthorize the existing Linear connection after changing the permission in Slack. Then run the same test with the same account and channel. [Permission refresh](https://linear.app/docs/slack#approve-missing-slack-permissions)                                  |
| Project updates land in the wrong place or duplicate a team feed | Compare the project bell's Slack destination with team and custom view destinations. Keep the route whose audience needs the event, then make one test change and check the receiving channel. [Notification settings](https://linear.app/docs/slack#notifications) |

If public-team previews still fail and Asks was installed before the ordinary Slack integration, check Linear's installation-order instructions. Reconnecting can require restoring templates and re-inviting the Asks app to configured channels. Record those settings before disconnecting anything. [Linear's installation-order guidance](https://linear.app/docs/slack#installation-order)

## Rollout checklist

- [ ] Verify the connected workspace, pilot channel, owning Linear team, and who can see each side.
- [ ] Use a synthetic issue to confirm creation, Slack-to-Linear replies, Linear-to-Slack replies, and closure in the original thread.
- [ ] Use a second Slack message to verify that a plain link preserves the reference without mirroring replies.
- [ ] Decide whether people without Linear accounts should file through a teammate or get an Asks intake channel of their own.
- [ ] Keep 1 channel feed for each audience and purpose. Assign someone to review it after the pilot.
- [ ] Tell reporters what happens if triage links a duplicate without syncing it, and name who will close the loop.

## When a recap is more useful than another feed

A report thread is useful when someone needs an answer about one issue. For a weekly handoff, the question is broader. Which export bugs closed this week, which are still open, and which need a decision? Carl is a Slack agent with public source code and a separate Linear connection. Its setup guide directs you to select read-only access during Linear authorization. A starter request is `@Carl use linear to list the reporting team's export bugs closed this week and link the ones still open.` Use that as a recap for a known audience. Keep the native integration for filing individual issues and maintaining their synced conversations. [Carl's Linear connection setup](https://github.com/hirecarl/carl/blob/main/apps/agent/README.md#connect-services-with-mcp)

Use the [bug triage template](/guides/slack-bug-triage-template) to collect the minimum needed before filing an issue. For weekly progress across issues, test the [read-only Linear Slack summary](/guides/linear-slack-summary) with a separate [Carl MCP connection](/guides/slack-mcp-bot).

If your team tracks work in Jira instead, run the [Jira Slack integration checks](/guides/jira-slack-integration); don't assume fields or sync behavior match Linear.

## FAQ

### Can someone without a Linear account create an issue from Slack?

Not with the standard integration. A teammate with access can create the issue and sync a channel thread that the reporter can participate in. If the reporter needs to submit issues independently, Linear Asks supports that on Business and Enterprise. Enterprise adds support for Asks in private Slack channels. [Linear's FAQ](https://linear.app/docs/slack#faq) · [Asks plan comparison](https://linear.app/docs/linear-asks-slack#linear-asks-vs-advanced-linear-asks)

### Does `/linear` sync a message thread?

No. It is a shortcut for creating an issue, and it does not work from inside a Slack thread, enable sync, or upload files to the issue. Start from the message's create action when you want a synced conversation. [Linear's slash command FAQ](https://linear.app/docs/slack#faq)

### Can I sync a Slack thread to an issue that already exists?

Yes. Linear supports multiple synced Slack threads on the same issue. Use the sync option in the rich issue preview or explicitly enable sync through the API. A pasted permalink attachment does not turn sync on. If a closing update matters to your process, test it on a disposable issue first. [Issue preview actions](https://linear.app/docs/slack#rich-unfurls-and-issue-actions) · [API FAQ](https://linear.app/docs/slack#faq) · [Multiple-thread update](https://linear.app/changelog/2026-04-16-linear-for-microsoft-teams#sync-multiple-slack-threads-to-an-issue)

### Can a private channel thread sync even if the issue link has no preview?

Yes. For native sync in a private Slack channel, invite Linear and test a reply in the synced thread. Separately, a link associated with a private Linear team won't unfurl. Check the replies in both places rather than using the preview as a signal that sync is working. [Private-channel sync](https://linear.app/docs/slack#sync-threads) · [Preview rules](https://linear.app/docs/slack#rich-unfurls-and-issue-actions)
