# How to build a Slack Workflow Builder form for team requests

A Slack Workflow Builder form turns a message like “Can I get a monitor?” into a request someone can act on. Build a workflow that starts from a link in Slack, add a form, then map its answers into a message to the team that owns the queue. For a first version, use 1 form and 1 destination. Workflow Builder is available on paid plans, and Slack admins can restrict who builds workflows. [Slack’s workflow creation guide](https://slack.com/help/articles/17542172840595-Build-a-workflow--Create-a-workflow-in-Slack) · [Slack’s form tutorial](https://slack.com/help/articles/24720245025555-Automations--Collect-information-with-a-simple-form)

If you only need one reviewer to pick up each request, a channel is enough. If you need to see who owns 12 open requests without reading 12 threads, start with a list or your ticketing system. Decide that before building the form. It determines what a successful submission actually produces.

## Choose fields that let someone take the next step

For this example, employees request loaner equipment. The reviewer needs to know what to reserve, when it’s needed, and what happens if it isn’t available. They don’t need a shipping address before deciding whether there’s a spare unit to lend.

| Question                      | Make it                     | Example                                                          | How it helps triage                                                    |
| ----------------------------- | --------------------------- | ---------------------------------------------------------------- | ---------------------------------------------------------------------- |
| What equipment do you need?   | Required, short answer      | External monitor for the test bench                              | Gives the reviewer a concrete item to find.                            |
| When do you need it?          | Required, date              | 2026-12-18                                                       | Lets the reviewer compare demand with availability.                    |
| What will it be used for?     | Required, explanation       | The current monitor disconnects during demos.                    | Helps the reviewer decide whether a substitute would work.             |
| What happens if it’s late?    | Required, one choice        | Blocks scheduled work, workaround available, or no hard deadline | Gives the reviewer a clearer signal than an “urgent” checkbox.         |
| Is there an existing request? | Optional, link or reference | IT-128                                                           | Lets the reviewer update existing work rather than create a duplicate. |

These are synthetic inputs. Phrase the form around facts the requester knows, and let the team doing the work set priority. “Blocks scheduled work” is a better signal than “high severity” because a person can answer it without knowing your prioritization policy. If the team really can act without a requested date, make that question optional instead of training people to enter a made-up date.

Put the scope in the workflow description or next to its link. For this equipment form, say it’s for internal loaners and replacements, the IT intake team reviews it, and outages must go through the separate incident route. Don’t collect passwords, payment details, personal information, or customer data simply because there’s room for another question. If a link is sufficient, check that the reviewers can open it before asking the requester to paste the contents elsewhere.

## Build the form and send answers to a channel

### 1. Start from a link

On desktop, open **Agents & tools → Workflows → New → Build Workflow**. If the sidebar doesn’t show **Agents & tools**, look for **Tools** under **More**. Click **Choose an event**, select **From a link**, then continue. The published link is meant to be shared and opened inside Slack. [Slack’s workflow creation guide](https://slack.com/help/articles/17542172840595-Build-a-workflow--Create-a-workflow-in-Slack)

You can also use **Workflows → Templates → Feedback report → Set Up**. This gives you an editable form and a message step. Slack’s template sends answers to the channel where the workflow was used and includes the submitter. For equipment intake, change that destination explicitly before you share the link. Posting the link in a staff channel should not mean publishing every answer there. [Slack’s Feedback report template instructions](https://slack.com/help/articles/24720245025555-Automations--Collect-information-with-a-simple-form)

### 2. Add and preview the form

Add a form step from the step library and title it **Request equipment**. Use **Add Question** for each field. Make the choices distinct enough that someone can pick the right one without having to read your policy. Put the item and date first so people understand the request before they explain its impact. Use **Preview Form**, check what’s required, then save. [Slack’s guide to editing and previewing a form](https://slack.com/help/articles/24720245025555-Automations--Collect-information-with-a-simple-form)

### 3. Map each answer to the message that reviewers will read

Add a **Send a message** step after the form. Select a fixed destination such as an internal **#it-intake** channel. Slack requires the builder to have posting permission for the chosen channel. In the message editor, type each label yourself, then use **Insert a variable** to pick its value from the form. Put the item at the top so reviewers can quickly distinguish 2 requests about different monitors. If reviewers should know who to contact, add the variable for the person who ran the workflow. [Slack’s message steps and variable picker](https://slack.com/help/articles/17542172840595-Build-a-workflow--Create-a-workflow-in-Slack)

This is the expected output for the synthetic submission. Entering this exact text in the editor would produce a static message, so use the variable picker for the item, date, reason, impact, reference, and requester.

```text
Equipment request: External monitor for the test bench
Needed by: 2026-12-18
Use: The current monitor disconnects during demos.
Impact if late: Workaround available
Existing request: IT-128
Requested by: @Jordan
```

If you add a receipt, send it to the person who used the workflow and put it after the step that writes to the team’s primary queue. Say what happened and what to do next, for example “IT received your request. If the date changes, contact the intake team and include the equipment name and original date.” Don’t say “approved,” promise shipment, or share a link to a private queue the requester hasn’t been invited to. Slack documents the workflow user variable as a way to select the recipient dynamically. [Slack’s dynamic recipient example](https://slack.com/help/articles/17542172840595-Build-a-workflow--Create-a-workflow-in-Slack)

![A staff member opens the link in Slack and submits the equipment form. The workflow sends answers to a fixed IT intake channel, with an optional receipt to the requester and a separate decision by IT.](img/slack-workflow-builder-form/equipment-request-flow.svg)

### 4. Set the audience before publishing

In Workflow Builder, open the top-right menu, select **Settings → Edit**, and review **Who can find and use this workflow?** Slack defaults to everyone in the workspace or organization. Restrict the initial audience to intended testers, assign a backup workflow manager, then select **Finish Up → Publish** and copy the link. A workflow manager can edit or unpublish it, so give that role to someone who can maintain the workflow, not everyone who can review a request. [Slack’s workflow permissions and publishing steps](https://slack.com/help/articles/17542172840595-Build-a-workflow--Create-a-workflow-in-Slack)

The people who can submit, the people who can see the channel or list, and the people who can manage or export the workflow are separate checks. Test them with real role differences rather than assuming a private intake channel makes the whole workflow private. In particular, check what’s visible to a requester who isn’t already in the intake channel. [Slack’s workflow access controls](https://slack.com/help/articles/17542172840595-Build-a-workflow--Create-a-workflow-in-Slack) · [Slack’s list sharing controls](https://slack.com/help/articles/27655266116627-Slack-lists--Collect-and-triage-requests) · [Slack’s form response export guide](https://slack.com/help/articles/15365848237971-Download-workflow-form-responses)

## Choose where responses should live

| Destination  | Choose it when                                                      | What to set up                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| ------------ | ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Channel      | A small team can claim requests and work them in threads.           | Send a message to a fixed channel with just the fields reviewers need. Assign a rotating intake owner. [Slack’s form-to-message tutorial](https://slack.com/help/articles/24720245025555-Automations--Collect-information-with-a-simple-form)                                                                                                                                                                                                                                                    |
| Slack list   | Requests need an assignee, status, and a view of what’s still open. | In the list, open **Workflows → Form → Set Up**. Exclude internal fields such as Assignee or Decision from the form and publish. Submissions become list items. [Slack’s guide to intake in Lists](https://slack.com/help/articles/27655266116627-Slack-lists--Collect-and-triage-requests)                                                                                                                                                                                                      |
| Google Sheet | Reviewers already report on requests in Sheets.                     | Add the Google Sheets **Add a spreadsheet row** step, select the spreadsheet and tab, and map each answer to its column. Choose whether the step uses your connected account or each requester’s account. Test in a tab with only the headers populated. Slack writes below the last preformatted row, so prefilled dropdowns can make new entries look missing. [Slack’s Google Sheets connector guide](https://slack.com/help/articles/11086384874259-Use-Google-Sheets-with-Workflow-Builder) |

If you already assign and close requests in a ticketing system, keep it as the record. A Slack post can tell the team something arrived, but don’t ask reviewers to maintain separate statuses in a Slack thread, a list, and a sheet. For a new process, have the on-duty reviewer respond to the first real requests in the queue before adding automation to that handoff.

Keep all equipment requests in one channel until a category genuinely changes who should see it or how quickly they should act. If that happens and your plan supports it, add a branch after the form. In **Add step → Utilities → Add a branch**, set an **Only continue if** condition on the impact answer. A request that blocks scheduled work could go to staffed triage, with the fallback going to normal intake. Give that fallback an owner too. Slack documents branching on Enterprise and on the new version of Business+. [Slack’s branch setup and plan requirements](https://slack.com/intl/en-gb/help/articles/42799802523283-Add-a-branch-to-a-workflow)

## Test one submission end to end before rollout

| Test                                                                                                                    | Expected result                                                                                                                                                                                                                           |
| ----------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| An allowed employee submits the monitor example from a conversation they can access.                                    | The planned queue gets the item with the correct date, impact, and reference. The intake owner finds it without help.                                                                                                                     |
| The employee leaves the required equipment field empty, then separately submits with only the optional reference blank. | The empty required field prevents submission. The blank optional field doesn’t stop a complete request from reaching the queue.                                                                                                           |
| An excluded full member tries the same link inside Slack.                                                               | The person can’t run the workflow. Pasting the URL into a browser wouldn’t test this because the link is Slack-only. [Slack’s link and access FAQ](https://slack.com/intl/en-gb/help/articles/26800170438419-FAQ--Slack-Workflow-Builder) |
| The allowed requester is not in the destination channel.                                                                | They can submit without seeing the private channel or its other requests. If you added a receipt, it reaches them without exposing the queue.                                                                                             |
| A reviewer finds that IT-128 already covers the equipment.                                                              | They update the existing request and tell the requester what changed. No second fulfillment task is opened.                                                                                                                               |

![A test matrix shows that an employee can submit without reading the intake queue, a reviewer can read the queue without managing the workflow, and a workflow manager can do both in the example setup.](img/slack-workflow-builder-form/intake-permission-tests.svg)

When you widen the pilot, update the workflow’s audience and share the same link in the team’s usual help conversation. If you change a question or destination later, edit the existing workflow, publish the changes, and submit one fresh test to every destination. If you need a different trigger, Slack directs managers to make a copy and publish it with the new trigger. Replace the old link and tell people where to go before retiring the old version. [Slack’s guide to editing published workflows](https://slack.com/intl/en-gb/help/articles/360054495774-Edit-and-manage-your-workflows)

For the first week, write down how many requests arrive, how many need a second question before anyone can act, and how many still have no owner at the team’s next review. Compare those counts to the old process when you have a baseline. If “What model?” is the question everyone asks, adjust that field. If requests already arrive complete but sit untouched, fix the review rotation instead. The rollout is ready when the regular owner and backup can both find, claim, and close a request.

## Troubleshoot a missing form, message, or row

Start with the exact Slack conversation, workflow name, and time the requester tried it. A manager can open **Agents & tools → Workflows → Managed by you** and select **View activity log** from the workflow’s menu. Filter by person, date, or status, then inspect the run details to see which steps completed. Slack’s activity log covers the last 90 days. [Slack’s activity log guide](https://slack.com/help/articles/360055655493-View-workflow-activity-logs)

- **No run appears.** Confirm the workflow was published, the link was opened inside Slack, and the requester is included in its audience. If they can use the link but can’t find the shortcut, check where the link was shared. [Slack’s workflow link FAQ](https://slack.com/intl/en-gb/help/articles/26800170438419-FAQ--Slack-Workflow-Builder)
- **The run completes, but the post shows labels or missing values.** Edit the message and select the variables from the form again. Submit different sample values for adjacent fields so a swapped mapping is easy to spot. [Slack’s variable setup guide](https://slack.com/help/articles/17542172840595-Build-a-workflow--Create-a-workflow-in-Slack)
- **The post arrived, but the spreadsheet row is missing.** Check the connector step, connected account, selected tab, and rows below any formatting. If one destination already has the request, check it before retrying so a spreadsheet repair doesn’t turn into a second intake notification. [Slack’s Google Sheets troubleshooting details](https://slack.com/help/articles/11086384874259-Use-Google-Sheets-with-Workflow-Builder) · [Slack’s activity log guide](https://slack.com/help/articles/360055655493-View-workflow-activity-logs)

For a routine daily update, adapt the [async standup workflow](/guides/async-standup-in-slack). For a signed deal, choose the fields from the [customer success handoff template](/guides/slack-sales-cs-handoff) rather than asking for every CRM field.

If the source system should submit requests rather than a person, compare the [Workflow Builder webhook guide](/guides/slack-workflow-webhook). To design the reviewer fields for bug intake, use the [Slack bug triage template](/guides/slack-bug-triage-template).

## FAQ

### Can I send the Slack form link by email or put it on a public site?

It’s not a public form link. Slack says link-triggered workflows must be shared and opened within Slack. Share the link in an accessible channel, DM, or canvas. Members can also find a published link workflow by typing **/** followed by its name after the link has been shared in a conversation they can access. For responses from people outside Slack, use an approved external form. [Slack’s Workflow Builder FAQ](https://slack.com/intl/en-gb/help/articles/26800170438419-FAQ--Slack-Workflow-Builder)

### Can someone in Slack Connect submit it?

Potentially. An admin must allow external workflow use, and the builder must include connected external organizations in that workflow’s audience. Third-party connector steps have a separate Slack Connect setting, and Slack prohibits certain workflow steps for external people. Test with an actual partner account before using it for external intake. [Slack’s Slack Connect workflow policies](https://slack.com/help/articles/14844871922195-Slack-administration--Manage-workflow-usage-in-Slack-Connect-conversations) · [Slack’s individual workflow access settings](https://slack.com/help/articles/17542172840595-Build-a-workflow--Create-a-workflow-in-Slack)

### How do I download my Slack form responses?

A workflow manager can open **Managed by you**, edit the workflow, and choose **Download form responses** from the top-right menu. If there are multiple forms, select the one you need. Slack sends the CSV download link by DM. If the menu item isn’t available, check that you’re a manager of the workflow and ask an admin whether exports are enabled. This is a separate export from the message where you chose to show a subset of answers. [Slack’s form export instructions](https://slack.com/help/articles/15365848237971-Download-workflow-form-responses) · [Slack’s CSV export example](https://d34u8crftukxnk.cloudfront.net/slackpress/prod/sites/6/30-Ways-to-Automate-Work-in-Slack.pdf#page=20)
