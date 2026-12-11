# How to run an async standup in Slack

Run an async standup in Slack by posting 1 prompt in a team channel, collecting replies in its thread, and having a named reviewer check blockers and missing replies at a set time. Use a Slack form feeding a List when the reviewer needs to sort updates by person or date. Neither route changes the key step. Compare the people who actually replied with the people who were expected to reply that day. Slack's own standup playbook describes both the scheduled prompt and the thread or form response options. [Slack's 2026 automation playbook, page 18](https://d34u8crftukxnk.cloudfront.net/slackpress/prod/sites/6/30-Ways-to-Automate-Work-in-Slack.pdf#page=18)

| If your team needs                                                     | Start with                                      | What still needs an owner                                          |
| ---------------------------------------------------------------------- | ----------------------------------------------- | ------------------------------------------------------------------ |
| A few quick updates and discussion in the same place                   | 1 dated prompt and 1 reply thread               | Read the replies, check for gaps, and act on blockers              |
| Consistent fields and a review that is easy to repeat                  | A link-triggered form connected to a Slack List | Maintain the roster, resolve duplicate rows, and review exceptions |
| Individual prompts in participants' time zones and targeted follow-ups | Evaluate a dedicated standup app                | Test reporting windows, planned absences, and who sees the answers |

## Start with one prompt and one reply thread

Choose the channel where the team can actually answer each other's requests. Post a new parent message for each check-in day and tell people to reply in its thread. One thread for the whole week makes Wednesday's late reply hard to distinguish from Thursday's on-time reply. If you're testing this for the first time, post manually for 2 check-ins before you automate the prompt. Slack documents how to reply in a thread without adding another top-level channel message. [Slack's thread guide](https://slack.com/help/articles/115000769927-Use-threads-to-organize-discussions-)

Copy this prompt and replace the example names and hours. For a recurring message that doesn't insert a date, say how to identify the workday, and have participants explicitly date corrections or late updates.

```text
Daily check-in | Thursday, 10 December
Reply in this thread by 16:00 UTC. Reviewer today: Rowan, backup Asha.

Moved: What changed since your last check-in? Link the ticket or decision if useful.
Next: What's the next thing you plan to move forward?
Help: What do you need, from whom, and by when? Say “none” if you're clear.

If you're late, reply here for this date. If an issue can't wait until review, use our usual escalation channel now.
```

A useful reply is “Moved: device setup passes on Android. Next: rerun on iOS. Help: can QA lend a test iPhone by 17:00 UTC?” That gives the reviewer a request they can assign. “Still working on tests” leaves them guessing. Keep evidence in the ticket or decision record and link it from the update rather than asking everyone to paste the same changelog into Slack.

If the team wants a simple recurring nudge, a full member can use Slack's `/remind` channel syntax. For example, `/remind #project-iris to start the Thursday check-in every Thursday at 10 AM` is a simple weekly nudge. Test it in a pilot channel and confirm the send time in your team’s chosen zone. Put the response deadline in the team’s instructions, separately from the time the prompt goes out. [Slack's channel reminder instructions](https://slack.com/help/articles/208423427-Set-a-reminder)

For a scheduled message with fuller instructions or a form link, open **Agents & tools** (or **Tools**) on desktop, then **Workflows → New → Build Workflow**. Choose **On a schedule**, set the date, time and cadence, and add a Slack message step for the target channel. Confirm you have posting permission there. Review the destination, then publish. Set the first run for a time you can observe, and check that participants can use the prompt or link as intended. A prompt workflow and a link-triggered form workflow are separate here. Opening the form is the participant's step. [Slack's workflow setup and posting permissions](https://slack.com/help/articles/17542172840595-Build-a-workflow--Create-a-workflow-in-Slack)

## Set up a Slack standup form that writes to a List

Use this once replies routinely need sorting, not just because the team has grown. In desktop Slack, go to **Home → Files**, then use the **+** and choose **List**. Name it for a single team, such as **Iris standup responses**. Edit the existing fields or add new ones from the header row. Give the check-in date its own field rather than using a task due date or inferring the workday from submission time. Slack documents List creation, field editing, and desktop filters. [Slack's Lists guide](https://slack.com/help/articles/27452748828179-Use-Lists-in-Slack)

| Field                                 | Who fills it in                                                      | How the reviewer uses it                                                            |
| ------------------------------------- | -------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| Check-in day                          | Participant                                                          | Match the workday printed on the prompt, even for a late reply                      |
| Participant                           | Workflow identity if the step supports it, otherwise the participant | Match a Slack account to the roster, not a typed name                               |
| Moved and next                        | Participant                                                          | Capture the change and next priority in separate short fields                       |
| Help needed and request               | Participant                                                          | Record what help would unblock the work and when it matters                         |
| Helper, next check, and review status | Reviewer                                                             | Track who accepted the blocker, when they'll check in, and whether it is still open |

1. In the list, open **Workflows** and select **Set Up** beside **Form**. Review the questions and use the eye icon to leave reviewer-only fields off the form. The generated workflow adds each submission to the list. Use **Open in Workflow Builder** to edit the generated workflow where needed. [Slack's instructions for list forms](https://slack.com/help/articles/37752114318227-Set-up-automations-for-lists-in-Slack)
2. In Workflow Builder, open the three-dot menu and select **Settings → Edit**. Check **Who can find and use this workflow?** before circulating the link. Slack's documented default for a workflow is the workspace or organization, so posting a link in a private channel by itself isn't an access rule. If the quick setup publishes the form before you reach its settings, use harmless questions and a pilot list until you have checked access. Share the final form link inside Slack. [Slack's workflow access and publishing controls](https://slack.com/help/articles/17542172840595-Build-a-workflow--Create-a-workflow-in-Slack)
3. Set the list audience separately. Use **Share** to check general access and decide who can view or edit the list. Treat a filtered view as a convenience, not a privacy boundary. Hiding a reviewer field from the form doesn't hide it from someone who can view the list. Have a participant test the form and an excluded teammate test the link and list access before using real updates. [Slack's List access controls](https://slack.com/intl/en-gb/help/articles/15678967614611-Manage-access-permissions-for-canvases-and-lists) · [Slack's List views](https://slack.com/help/articles/27452748828179-Use-Lists-in-Slack)

Slack documents a variable for the person who ran a workflow, but the variables available depend on the step. If the generated list write accepts that variable for your participant field, map it and test with 2 accounts. If it doesn't, treat the selected person field as self-reported. Before clearing a disputed absence, check the relevant workflow run or ask the person to confirm in the thread. A selected name alone doesn't prove who submitted the row. [Slack's guidance on workflow variables](https://slack.com/help/articles/17542172840595-Build-a-workflow--Create-a-workflow-in-Slack) · [Slack's workflow activity log](https://slack.com/intl/en-gb/help/articles/360055655493-View-workflow-activity-logs)

![A scheduled message leads to a dated thread or form submissions in a list. A separate workday roster meets those replies at the reviewer, who routes blockers and checks on missing people.](img/async-standup-in-slack/standup-flow.svg)

## Review who replied and what needs attention

Decide the team's workday and cutoff before you start. With a shared window, pick a time when the latest-starting group has a fair chance to reply and someone is still available to help. With little overlap, keep separate cutoffs and a reviewer for each group. Don't mark the later group missing during the earlier review. Recheck the schedule when time zones change clocks on different dates, and write the agreed zone in the prompt.

At the cutoff, start with the expected roster, not the channel member list. Include the people working on this team that day. Remove known absences and non-working days for the people affected without publishing why they are away. Compare that roster with the unique accounts in the dated thread or list. In a List, filter by **Check-in day** and group by **Participant**. If the original and a correction came from the same person, count 1 reply and use the confirmed correction to act on the work. [Slack's List filter and grouping guide](https://slack.com/help/articles/27452748828179-Use-Lists-in-Slack)

Take a fictional Thursday with 4 teammates and a 16:00 UTC cutoff. The following times represent when the reviewer saw the submissions arrive, not the check-in date the participants selected.

| Person | What came in for Thursday             | How it counts                                         |
| ------ | ------------------------------------- | ----------------------------------------------------- |
| Asha   | 14:02 update and 15:10 correction     | 1 on-time reporter. Use the correction.               |
| Mina   | 15:30 update asking for a test device | 1 on-time reporter. Find a helper.                    |
| Jules  | Nothing at cutoff, then a 16:25 reply | Missing at 16:00, late at 16:25. Clear the follow-up. |
| Eli    | Scheduled day off                     | Not expected. No nudge.                               |

At 16:00 there are 3 rows, but just **2 of 3 expected people** have replied. The reviewer sends Jules one direct check-in asking if anything is blocking the update, not a channel-wide nudge. When Jules replies, the total received rises to 3 of 3. Leave the cutoff count at 2 of 3 and record “all received, 1 late.” If a reply is on the wrong date, confirm the intended day before changing either day's count.

![In the worked example Asha's update and correction plus Mina's reply make 3 rows but only 2 on-time respondents. A late reply from Jules clears the follow-up without changing the cutoff count. Eli is off the roster.](img/async-standup-in-slack/cutoff-example.svg)

Do the blocker review separately from the missing-reply review. For Mina, the reviewer could write “Asha will check the device cabinet by 17:00 UTC. If there is no loaner, Mina will tell the release owner the iOS test is still blocked.” Wait for Asha to accept before calling that assignment confirmed. Bring unresolved blockers into the next handoff even if tomorrow's submission doesn't repeat them.

If you already use Carl, you can ask `@Carl` in the update thread to draft a handoff from the messages there. Ask for the confirmed blocker, helper and next check, and say to mark any helper not confirmed in the thread as unconfirmed. Carl's documentation says a thread mention includes the parent message and recent replies. Verify the draft against the thread, especially after a correction. Use the roster and replies to track participation, not the handoff. [Carl's documented Slack thread context](https://github.com/hirecarl/carl/blob/main/apps/agent/README.md#slack-context-and-memory)

## Troubleshoot a rollout before expanding it

| What went wrong                               | What to check first                                                                                                                                                                                                                                                                                                                                                                        |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| No prompt arrived                             | Check the published schedule and selected channel. Have the workflow manager check the activity log for a run or an error. [Slack's activity log](https://slack.com/intl/en-gb/help/articles/360055655493-View-workflow-activity-logs)                                                                                                                                                     |
| The prompt arrived but the form won't open    | Click the link inside Slack using a participant account. Check the workflow's audience, not only channel membership. [Slack's Workflow Builder FAQ](https://slack.com/intl/en-gb/help/articles/26800170438419-FAQ--Slack-Workflow-Builder)                                                                                                                                                 |
| A teammate submitted but the list looks empty | Clear the date filter, look for the test item and check the workflow run. If it errored, give the team the dated thread as a fallback and check for duplicates before reconciling. [Slack's List filters](https://slack.com/help/articles/27452748828179-Use-Lists-in-Slack) · [Slack's activity log](https://slack.com/intl/en-gb/help/articles/360055655493-View-workflow-activity-logs) |
| Same blocker shows up 3 days in a row         | Open a tracked issue with a named helper and a next decision. If people need to negotiate a tradeoff, use a short call for that decision, not a return to a daily status meeting.                                                                                                                                                                                                          |

Pilot with 1 team for 5 workdays. Include a tester in the latest working time zone and use fake entries to exercise a duplicate, a late reply and a scheduled absence. Check that the backup reviewer can run the cutoff review without the workflow creator. Track the number of people expected, the number on time, how long review takes, and whether help requests leave review with an owner. If the thread is producing reliable counts and useful follow-up, keep it. Switch to a form if inconsistent answers or sorting are the recurring problem. Evaluate an app if manual DM reminders, absences, or reporting windows are the work you need to remove. Set the old recurring prompt aside when you switch so the team has exactly 1 place to answer.

Use a [Slack Workflow Builder form](/guides/slack-workflow-builder-form) if a missing field slows review. If there's one report with enough impact to file, hand it off with the [Slack bug triage template](/guides/slack-bug-triage-template).

Compare an [async standup with a plain Slack reminder](/guides/slack-reminder-bot) before adding a new workflow. If the team has already responded but needs a recap, use a [Slack thread summary](/guides/slack-thread-summary).

## FAQ

### Can I run a daily standup on Slack's free plan?

Yes, use a dated channel message and its reply thread. A full member can use a simple channel reminder. Slack documents reminders on all subscriptions, while Workflow Builder and List form automations are paid features. If your plan supports Workflow Builder but you don't see it, check whether an owner or admin has limited access. [Slack reminders](https://slack.com/help/articles/208423427-Set-a-reminder) · [Workflow Builder access](https://slack.com/help/articles/17542172840595-Build-a-workflow--Create-a-workflow-in-Slack) · [List form availability](https://slack.com/help/articles/37752114318227-Set-up-automations-for-lists-in-Slack)

### Does the Slack form remind only the people who haven't replied?

Not in this setup. A channel prompt sends the same message to the selected channel, and the form adds a row when someone submits. The roster comparison and nudge belong to your reviewer. If those are the tasks you want to automate, Geekbot documents personal reporting times, reminders for people who haven't reported, and out-of-office periods. Test the behavior with a missed update and an absence before replacing your roster check. [Slack's List form behavior](https://slack.com/help/articles/37752114318227-Set-up-automations-for-lists-in-Slack) · [Geekbot's standup features](https://help.geekbot.com/en/articles/14007711-geekbot-features)

### Can someone launch the form from a link in their calendar or email?

Use the calendar or email to point people to the channel message that contains the link. Slack says link-triggered workflows must be opened from within Slack. A link pasted directly into an email or opened in the browser isn't a substitute. [Slack's Workflow Builder FAQ](https://slack.com/intl/en-gb/help/articles/26800170438419-FAQ--Slack-Workflow-Builder)
