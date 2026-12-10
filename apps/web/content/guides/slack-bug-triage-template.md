# Slack bug triage template for QA and engineering

A Slack report should leave triage with a decision: reproduce it, link a duplicate, file a bug, or treat it as an incident. Start with expected versus actual behavior and a source link. Don't ask someone to open a tracker issue until the intake owner knows which route applies. [Slack's engineering automation playbook, page 19](https://d34u8crftukxnk.cloudfront.net/slackpress/prod/sites/6/30-Ways-to-Automate-Work-in-Slack.pdf#page=19) · [Slack's bug reporting template](https://slack.com/intl/en-gb/templates/bug-intake-triage)

## Copy this bug report

Put this in your bug channel or use these fields in a Slack form. Let people write "unknown" when they don't have an answer.

```text
Issue: [action and what went wrong]
Found in: [environment, build, browser or device]
First seen: [date, time and time zone]
Steps to reproduce: [starting state and steps, or unable to reproduce yet]
Expected: [what should have happened]
Observed: [what actually happened]
Impact: [who or what is affected, frequency, and what is unknown]
Workaround: [verified workaround, none known, or not checked]
Evidence: [approved screenshot, sanitized logs, or internal links]
Related issue: [possible duplicate, if known]
```

For example, "CSV export displays yesterday's date in the filename" tells the reviewer more than "export is broken." If QA verified the wrong name but did not check the file contents, say that. Filename and content are separate claims.

### Ask for the smallest report that lets someone act

Separate facts a reporter usually knows from judgments the reviewer owns. The reporter can say which button they pressed, what they expected and whether the same thing happened twice. They may not know whether a change caused it or how many people are affected. If you require a diagnosis on submission, people will either stop reporting or enter guesses the next reviewer has to undo. Make the first 3 fields the action, expected result and observed result. Ask for the build and safe evidence next. Leave the owning team and priority for triage.

Use sample data to reproduce a defect involving a customer export. If the evidence already lives in a restricted system, link the record and state who can open it. An attachment should not be the only way to learn what failed. The report still needs a sentence that names the symptom. Conversely, if only the attachment contains a customer ID, don't repeat it in a Slack channel just to make the prose match.

Choose a clear title when transferring to a tracker. A useful one states the affected action and visible failure. Keep the environment in the report body unless it distinguishes the problem, such as a failure only in a test build. Avoid title guesses like “timezone parser regression” until someone has confirmed the cause.

![Triage starts with active impact, compares evidence and build, then chooses a question, duplicate link, bug, or incident route.](img/slack-bug-triage-template/triage-route.svg)

## Give the triage owner a short list of decisions

| What the reviewer finds                             | What to do next                                                                                                                                                                                                                                                                                                  |
| --------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| An active incident under your response policy       | Use your established incident route and link the incident record. Don't leave it waiting in the intake queue.                                                                                                                                                                                                    |
| A likely duplicate                                  | Check the existing issue against the version and observed behavior. If it matches, link it and add useful new evidence there. If the old issue was closed as fixed and the report comes from a build containing that fix, have the owner check it as a possible regression instead of closing it as a duplicate. |
| A candidate bug with enough evidence to investigate | File or update the tracker issue. Name the team taking it and state the agreed priority.                                                                                                                                                                                                                         |
| A report missing a key detail                       | Ask the most useful question and name who will follow up. Keep it open until someone makes the next decision.                                                                                                                                                                                                    |
| Expected behavior or a feature request              | Explain the outcome to the reporter and link the right feedback route if needed.                                                                                                                                                                                                                                 |

Treat severity as impact and priority as the order in which the team plans to act. A low-impact defect may be a high-priority release fix if it affects a flow the team is about to ship. Record both judgments when they differ.

### Record severity separately from the work queue

| Example                                                                         | Impact judgment                                         | Work decision                                                   |
| ------------------------------------------------------------------------------- | ------------------------------------------------------- | --------------------------------------------------------------- |
| Invoice download is blocked for several known customers and no workaround works | High impact for those customers. Broader reach unknown. | Check the incident threshold and assign an owner immediately.   |
| A typo appears in a feature due to ship tomorrow                                | Low direct impact.                                      | Fix before release if the owner agrees it is a gate.            |
| A report crashes only with a synthetic unsupported file                         | Limited evidence and uncertain customer impact.         | Check the intended input behavior before naming severity.       |
| An intermittent delay disappeared after retry                                   | Record observed delay and verified workaround.          | Set a time to gather frequency evidence or close with a reason. |

Apply your team's own severity definitions. Escalate when your response policy says to, and revise the classification when evidence changes. If you need someone to estimate blast radius, make that a task rather than filling the impact field with a guess. A high-priority issue should name the reason it goes ahead of other work.

For a report lacking a key fact, say what you will do with the answer. “Which build produced that output? The existing issue was fixed in 2.8.1.” That gives the reporter a specific check. If they cannot find the build, record that and use another way to establish where it occurred. Make an open report someone's responsibility even when it isn't ready for engineering yet.

## Start with Slack's native intake

Slack's bug reporting template gives you a form, a tracking list, reporting instructions, and status notifications on a plan with Lists. Slack Lists are a paid feature. If you don't have Lists, start with the pasted template above in a triage channel. [Slack Lists availability](https://slack.com/help/articles/27452748828179-Use-lists-in-Slack) Customize the form for reporter facts. Keep confirmed severity, disposition, owner, and tracker link as reviewer fields. Use the form's eye icon to hide reviewer fields while keeping them on the list. [Slack bug reporting template](https://slack.com/intl/en-gb/templates/bug-intake-triage) · [Slack's form field controls](https://slack.com/help/articles/37752114318227-Set-up-automations-for-lists-in-Slack)

A form can hide a reviewer field without removing edit access to the list. Keep list editing with reviewers and test that a reporter can submit without changing disposition. [Slack list sharing and visibility](https://slack.com/intl/en-gb/help/articles/15678967614611-Manage-access-permissions-for-canvases-and-lists) Assign someone to watch new items. After they file an accepted report in GitHub or another tracker, put the issue URL in the intake entry and reply to the reporter. To create or link GitHub issues in Slack, see the [Slack GitHub integration guide](/guides/slack-github-integration).

### Decide where the accepted bug will live

Keep one record authoritative for each job. Slack is where the reporter and reviewer talk. A Slack list can hold disposition and the reviewer on duty. The engineering issue is where the team tracks reproduction, the fix, and verification once the bug is accepted. If you do not need a middle layer, use the Slack thread and a single tracker issue. Don't maintain two copies of the entire issue description.

In GitHub's Slack integration, confirm the destination repository before opening a new issue. The selected repo can come from the channel's last use. Copy the evidence after checking it fits that repository's audience. In Linear, choose the issue template for the intended team if it is available. If your team uses Linear Triage, check the resulting issue state rather than treating creation as acceptance. A configured default template can override the default Triage state. [GitHub's Slack issue creation](https://docs.github.com/en/integrations/tutorials/slack/create-issues) · [Linear issue templates](https://linear.app/docs/issue-templates) · [Linear Triage](https://linear.app/docs/triage)

## When the report starts as a messy thread

If Carl is installed and can access the channel, ask it to format the evidence before a reviewer takes over. Paste any essential facts that may be missing from recent replies. No external connector or GitHub coding setup is needed for this draft. [Carl's Slack thread context](https://github.com/hirecarl/carl/blob/main/apps/agent/README.md#slack-context-and-memory)

```text
@Carl draft a bug triage note using this thread and the evidence I pasted.
Split observed results from guesses. Keep the environment and build with
each reproduction attempt. Flag the most useful missing detail.
List any mentioned duplicate as unverified. Do not fetch anything,
create a ticket, assign severity, or start a fix.
```

The reviewer checks the facts and chooses the route. Once a GitHub issue is ready and the expected behavior is clear, the [Slack coding agent guide](/guides/slack-coding-agent) covers the separate job of opening a PR for review.

## Compare 4 reports before filing

| Report in Slack                                                                                              | Triage decision                                                                                                                                          |
| ------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| An export omits the final day on a sample UTC date range. A tester reproduces it with confirmed inputs.      | File 1 issue with exact bounds, expected row and actual output. Assign the owning team and send the link to the reporter.                                |
| Another team reports the same endpoint, date-boundary condition and result. The first issue is already open. | Link the existing issue and add only new evidence. Don't file a second bug because the source message is different.                                      |
| The export fails again on a build that includes the earlier fix.                                             | Keep the prior issue link and current build. Ask the owner whether to reopen the old issue or file a linked regression.                                  |
| A report says users can't complete checkout right now and the failure is spreading.                          | Use the [incident response path](/guides/slack-incident-management) immediately and record the time and impact. Don't wait for a normal intake response. |

These reports are fictional. If you ask Carl to organize a report, have a person verify each detail and choose the route. Carl's GitHub add-on is for the reviewable code change after triage, not a decision about incident severity. [Carl's coding scope](https://github.com/hirecarl/carl/blob/main/apps/agent/README.md#4-enable-coding-and-analysis-on-workers-paid)

## Work through a closed issue that looks like a duplicate

Assume issue `REPORT-162` documented a CSV export that omitted the final day for a user in UTC. The reporter sees an incomplete file on version 2.8.1, the build that should contain the fix. Ask for the exact date range, time zone and expected last row. Have the reviewer compare with the accepted earlier reproduction. Test the current build with synthetic input and the same bounds. If the row still goes missing, save the 2 build numbers and the fixture result on the linked regression. If the latest build works and the report came from an older deployment, the next task is to verify the customer's version before opening another defect.

Now assume the file contains the right data but its filename displays yesterday's date. Link the earlier export issue as context only. The surface is the same but the observed behavior and acceptance check differ. An engineering owner may choose to investigate both together. Triage should preserve the distinction so the test for the missing row cannot accidentally be counted as a fix to the filename.

![Matching reports add evidence to the open issue. A failure after the fix is a possible regression. A wrong filename is distinct from missing data.](img/slack-bug-triage-template/duplicate-regression.svg)

## Check the workflow with 1 reporter and 1 reviewer

Have a teammate submit a harmless incomplete report, then run a second case with a verified duplicate. In the first case, confirm the reviewer asks for exactly the evidence they need and someone owns the follow-up. In the second, verify that the existing issue gets the useful new observation and the reporter receives the correct link. Also confirm the reporter cannot change reviewer-only fields when the process calls for that boundary. Hiding a question in a form doesn't change the underlying list's access. [Slack list sharing controls](https://slack.com/intl/en-gb/help/articles/15678967614611-Manage-access-permissions-for-canvases-and-lists)

Measure useful decisions rather than submissions. For a week, count accepted tickets with a reproducible fixture, duplicates linked instead of refiled, and open items with no named reviewer. If a form field hasn't changed a decision in several reports, consider making it optional. If every second report needs the same build follow-up, move the build question earlier in the form.

A [Workflow Builder intake form](/guides/slack-workflow-builder-form) can help when reports routinely miss the same 2 details.

## FAQ

### Does every Slack bug report need a new ticket?

No. Link a verified duplicate to its existing issue. If it's unclear whether it matches, ask for the build and actual result before deciding. A report that appears after the fix may need a regression investigation.

### How is this different from support escalation?

Bug triage decides whether and where a reported defect should be tracked. A [support escalation to engineering](/guides/slack-support-escalation) also assigns responsibility for communicating with the customer and sets the next update time.
