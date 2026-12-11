# Slackbot custom responses: How to set up Automated Messages

To make Slack answer “new hire equipment form” with a fixed link, open **Customize workspace → Automated Messages**, choose **Add Message**, and save the phrase and your reply. Automated Messages is the name to look for if an older guide tells you to use Slackbot custom responses. It works in internal channels and your DM to yourself, not in DMs with coworkers or in Slack Connect. It posts the text you wrote. You do not need to configure the AI Slackbot to use it. [Slack's Automated Messages guide](https://slack.com/help/articles/48274850071187-Create-automated-messages-in-Slack)

A fixed reply is a good fit when every person gets the same next step. It can point everyone to the equipment request form, for example, but it does not check whether anyone has already submitted it. That distinction makes it easier to pick the right setup and know what to test.

## How to add a custom response in Slack

Start from Slack on desktop so you can follow the workspace menus in Slack's instructions. If you have more than 1 workspace open, verify the workspace name before making a change. The rule should live where people actually ask the question. [Slack's setup instructions](https://slack.com/help/articles/48274850071187-Create-automated-messages-in-Slack)

1. **Open Customize workspace.** On Free, Pro, or Business+, click the workspace name from **Home**. Go through **Tools & settings → Customize workspace**. Owners and admins can also get there from **Admin** in the sidebar. On Enterprise, click the organization name, select **Customize workspace**, then pick the workspace in the dropdown.
2. **Look for an existing reply.** Open **Automated Messages** and scan for the phrase you intend to use and nearby variations. If there is already a reply for the same form, update it with the person who owns the process instead of creating a competing rule.
3. **Add the phrase and write the response.** Click **Add Message**. Start with a single distinctive phrase and a single reply. Put the main link first, then add a short instruction or fallback. You can try variations later if testing shows that people reasonably expect them to work.
4. **Save and test a fresh message.** In your own DM, send the phrase by itself. Then open the response link and make sure it still leads to the correct page. In the intended internal test channel, ask one colleague to repeat the test and check their access to the destination. [Slack's setup and conversation limits](https://slack.com/help/articles/48274850071187-Create-automated-messages-in-Slack)

![Slack Automated Messages setup on Free, Pro, and Business+ versus Enterprise, with both paths ending in saving the phrase and testing in your own DM](img/slackbot-custom-responses/setup-path.svg)

If you cannot add a message, ask an owner or admin to check **Workspace settings → Permissions → Automated messages → Expand** for the workspace in question. On Free, Pro, and Business+ they can start from **Admin**. On Enterprise they can reach **Workspace settings** through **Tools & settings** under the organization name and select the workspace if prompted. The permission is enabled for members by default, but an owner or admin can restrict it. [Slack's admin permission controls](https://slack.com/help/articles/48276514061459-Manage-permissions-for-automated-messages)

## Worked example: Send new hires to the equipment form

Say People Ops keeps getting asked where to request a laptop. Everyone needs the same intake form, but delivery dates and existing orders are handled separately. Automate the first answer only. “Equipment” is a poor trigger because it also appears in shipment updates, office moves, and hardware discussions. **New hire equipment form** makes the rule easier to teach and less likely to interrupt unrelated messages.

Here is a hypothetical rule. Replace the bracketed text with an approved link and contact route before saving it.

> **Trigger** `new hire equipment form`
>
> **Reply** Request a laptop or accessories using [equipment request form link]. Already submitted your request? Contact People Ops through [internal help link] rather than submitting again.

Put the link to the form in Slack, not a delivery address, approval code, or personalized order status. Let the form handle who can open it and what they can submit. Ask a teammate with ordinary new-hire access to open the form from the test reply. A correct bot reply and a working destination are 2 different things. If the person gets an access error, fix the form permissions instead of pasting the form's contents into the response.

Run the checks below before telling your team about the rule. They are test cases, not a claim about how Slack matches every possible message. The official guide says that Slack responds to configured keywords or phrases, but it does not spell out how Automated Messages treats capitalization, punctuation, or competing triggers. [Slack's documented trigger behavior](https://slack.com/help/articles/48274850071187-Create-automated-messages-in-Slack)

| Send or try                                                                                  | What to check                                                                                             |
| -------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `new hire equipment form` in your own DM                                                     | Baseline. The reply uses the wording you saved and points to the right form.                              |
| `Does anyone have the new hire equipment form?` as a new message in an internal test channel | Check whether the phrase works in a normal sentence. If not, teach the tested standalone phrase first.    |
| `New hire equipment form?` and the same phrase in an internal thread                         | Try one change at a time so you know whether case, punctuation, or placement changes the result.          |
| `The equipment arrived this morning` in the same internal channel                            | Check that an ordinary update does not trigger a reply. If it does, inspect other rules as well as yours. |
| The exact phrase in a coworker DM or Slack Connect test conversation                         | No response is expected in these conversation types. Keep both tests free of private information.         |
| Open the linked form as an intended recipient                                                | Confirm the recipient can use the current form without having to request additional access.               |

If your team uses synonyms such as “laptop request form,” try each as its own test case. Use wording you have seen in real requests rather than guessing 10 variations upfront. If you have a separate rule for laptop repairs, test a sentence containing both phrases. If the resulting answer is confusing, separate the phrases more clearly or combine them into one reply that points to both destinations. Do not rely on an undocumented order of precedence.

## What to check when a reply does not show up

![Troubleshooting starts with the saved phrase in a DM to yourself, then checks the workspace and permissions, the conversation type, and the reply link](img/slackbot-custom-responses/troubleshoot-path.svg)

**Nothing happens in my own DM.** Start by confirming that it is your DM to yourself, not the Slackbot conversation. Copy the saved phrase into a new message without an @mention, extra text, or punctuation. Reopen the rule to check that it saved, confirm the workspace, and have an owner or admin verify the permission if you cannot see or change the rule. If the simplest test still fails, give your admin the workspace name, exact test phrase, and time it was sent so they can reproduce it without guessing. [Slack's conversation and permission details](https://slack.com/help/articles/48274850071187-Create-automated-messages-in-Slack) · [Slack's permission settings](https://slack.com/help/articles/48276514061459-Manage-permissions-for-automated-messages)

**It works in my own DM, but not where people ask.** Check the conversation type first. An ordinary coworker DM and Slack Connect are outside the feature's documented scope. In Enterprise, a response created in 1 workspace does not carry into channels in another workspace. If you are in an eligible channel in the right workspace, try a fresh top-level message before adding punctuation or trying a thread so you can isolate the difference. [Slack's supported conversations and Enterprise scope](https://slack.com/help/articles/48274850071187-Create-automated-messages-in-Slack)

**It answers too often or the wrong reply appears.** Note the exact incoming message and the exact reply. Look for an existing rule that could explain the response instead of assuming your new rule is broken. Use the pencil icon to edit the trigger or reply, or the **X** to remove a rule. If you remove a rule somebody else added, keep a copy of the old text and tell its owner where to update the replacement. Retest both a legitimate request and the unrelated message that previously produced noise. [Slack's edit and delete controls](https://slack.com/help/articles/48274850071187-Create-automated-messages-in-Slack)

**The reply appears, but nobody can complete the next step.** Check that the destination has not moved and that a normal recipient can access it. If everyone can open it but still asks what to do, add 1 concrete instruction ahead of the link. “Submit one request per new hire” is more useful than “Read more here.”

## Automated Messages vs. Workflow Builder vs. AI Slackbot

| What you want Slack to do                                                                    | Best starting point                                                                                                                                                                                                                                                                                                                              |
| -------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Post the same link or short policy whenever the team uses a phrase in eligible conversations | **Automated Messages.** Set a keyword or phrase and provide the text to send. Available on all Slack plans, subject to workspace restrictions. [Slack setup guide](https://slack.com/help/articles/48274850071187-Create-automated-messages-in-Slack)                                                                                            |
| Watch only a specific channel or run several configured steps when a keyword appears         | **Workflow Builder.** Select the eligible channels and keyword conditions, then add your steps. The message trigger is on paid plans and admins can restrict who builds it and whether private channels can use it. [Slack keyword workflows](https://slack.com/help/articles/43844341409811-Create-a-Slack-workflow-that-starts-with-a-keyword) |
| Answer a question that depends on what somebody asks or what Slackbot finds in context       | **AI Slackbot.** Ask a question from the Slackbot entry point. This is separate from the workspace setting that stores fixed replies. [How to work with Slackbot](https://slack.com/help/articles/202026038-How-to-work-with-Slackbot)                                                                                                           |
| Let people choose when to submit a request without listening for chat wording                | **A link-based workflow.** Share the link where people need it and let them start the workflow themselves. [Slack Workflow Builder FAQ](https://slack.com/intl/en-gb/help/articles/26800170438419-FAQ--Slack-Workflow-Builder)                                                                                                                   |

### How to make a one-channel keyword reply

If the equipment prompt should work only in a dedicated internal channel, set it up as a keyword workflow rather than adding a second workspace reply. From **Agents & tools → Workflows**, select **New → Build workflow**. If your sidebar shows **Tools** instead of **Agents & tools**, start there. Choose **When a message is posted**, select the intended channel, and add your keyword condition. Add a send-message step and set its destination. Publish the workflow, test a matching message in the intended channel, and confirm the same text in an excluded internal channel does not produce the reply. If people already use a workspace-wide rule for the same phrase, coordinate when to remove it so the two setups do not overlap. The keyword workflow cannot be configured in channels with external people. [Slack's keyword workflow setup and limits](https://slack.com/help/articles/43844341409811-Create-a-Slack-workflow-that-starts-with-a-keyword) · [Slack's workflow steps](https://slack.com/help/articles/17542172840595-Build-a-workflow--Create-a-workflow-in-Slack/)

## Checklist before you share the trigger

- The reply gives the same answer to every intended recipient, with no private information.
- The trigger is distinctive enough that it does not collide with routine conversation.
- The exact phrase works in your own DM and in the internal channel where people will use it.
- A teammate can open the link without admin privileges, and the destination has a clear owner.
- You know what wording you support and what to do if people ask in an unsupported conversation.
- Someone can change or remove the rule when the form or policy changes.

For a regular scheduled nudge rather than a keyword reply, use a [Slack reminder](/guides/slack-reminder-bot). If you need answers submitted in a fixed format, start with a [Workflow Builder form](/guides/slack-workflow-builder-form). For summaries and decisions that require context, compare [Slack AI agent workflows](/guides/slack-ai-agent).

## FAQ

### Where did the Slackbot customization tab go?

Look for **Automated Messages** under **Customize workspace**. The Slackbot tab or button opens the AI assistant, not the workspace controls for saving keyword replies. [Slack Automated Messages setup](https://slack.com/help/articles/48274850071187-Create-automated-messages-in-Slack) · [Slackbot entry points](https://slack.com/help/articles/202026038-How-to-work-with-Slackbot)

### Can I set up Slackbot custom responses on the Free plan?

Yes. Slack includes Automated Messages on all plans. If your workspace has restricted access, ask an owner or admin to confirm your permissions before assuming you need to upgrade. [Slack availability and permissions](https://slack.com/help/articles/48274850071187-Create-automated-messages-in-Slack)

### Can I use a regular expression or require an exact sentence?

Slack's setup guide documents keywords and phrases, not regular expressions or an exact-sentence mode. Use a distinctive plain-text phrase and test it by itself, in a longer message, and in an unrelated sentence that uses some of the same words. If your process requires tighter control, consider a link someone deliberately clicks rather than relying on how a chat message is matched. [Slack's Automated Messages guide](https://slack.com/help/articles/48274850071187-Create-automated-messages-in-Slack) · [Slack Workflow Builder FAQ](https://slack.com/intl/en-gb/help/articles/26800170438419-FAQ--Slack-Workflow-Builder)

### Can I send custom responses in DMs or Slack Connect?

In your own DM, yes. Slack says these responses do not post in DMs with other people or in Slack Connect conversations. Changing the keyword will not fix an unsupported destination. [Slack's conversation rules](https://slack.com/help/articles/48274850071187-Create-automated-messages-in-Slack)

### Can I turn off a custom response someone else created?

If you have permission to manage Automated Messages, find the rule and click its **X**. Use the pencil if the response still serves a purpose and only needs better wording or a new link. Then send the old phrase in your test conversation to check that the unwanted reply has stopped. [Slack's edit and delete controls](https://slack.com/help/articles/48274850071187-Create-automated-messages-in-Slack)
