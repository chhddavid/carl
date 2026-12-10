# How to draft an investor update from Slack

Use Slack to find what changed. Use closed reports and confirmed decisions to check what you can say about it. For example, “export is live” might be perfectly clear to the team that opened a pilot for 2 accounts. To an investor, it can read like a general release. The rollout record tells you which version is true.

By the end of this workflow, you have 2 documents. The first is a short investor update draft. The second is an internal record that lets the founder check each claim against its source. Nothing here sends or schedules the update.

## Set up the month before you collect notes

Set the reporting period, cutoff, and reviewer. A November update might cover November 1 through 30 in the company's reporting time zone, with closed figures due December 4. A deal signed on December 2 is a December event even if it arrived before the cutoff.

Start a thread in an approved internal conversation for each reporting period. Give finance, product, and sales a named owner rather than asking everyone for “any highlights.” Keep the thread small enough that the people in it are allowed to see the inputs. If someone who can suggest a product highlight shouldn't see finance figures, have finance submit directly in the restricted source sheet. Put the approval date and audience at the top of that sheet. “Approved for existing investors” is more useful than a bare “approved.”

At the start of the month, look back at the last update for open commitments. If you said you would bring the export pilot to 5 accounts, that is a useful question to ask the product owner, even if nobody mentioned it this month. Keep the prior email as a reference for promises, metric order, and tone. Don't reuse it as proof that a metric or claim is still current. For an update structure with a consistent metrics block, highlights, setbacks, and specific asks, see [Visible's investor update guide](https://visible.vc/blog/how-to-write-the-perfect-investor-update/).

Paste this request in the intake thread or ask owners for the same fields in their existing workflow.

```text
November 1 to 30 update | Inputs due December 4
Add 1 change and why it matters. Give its source, owner and period.
For metrics, add the unit, definition and comparable prior figure.
Label actuals, forecasts and gaps. Note anything restricted to a narrower audience.
For open items, name who can resolve them.
```

On Slack desktop, hover the relevant message, open the 3-dot menu, and choose **Copy link**. Capture the reply that confirms the change if the top of the thread is stale. Put the link in the internal record, where reviewers can check it. Avoid forwarding the original to collect evidence in a wider conversation. Slack can show a preview when a message link is shared and offers a choice to show the message or only the link for private channels and DMs. [Slack's message link instructions](https://slack.com/help/articles/203274767-Forward-messages-in-Slack)

![Slack notes point to claims to check. A closed report or decision record verifies each claim, and the disclosure decision controls what reaches the investor draft.](img/investor-update-from-slack/notes-to-draft.svg)

## Build a claim sheet someone else can check

Use 1 row per statement. A claim like “we grew MRR and shipped export” needs separate rows because finance and product will check different facts. Give each row a short ID, put exact figures alongside dates and definitions, and write the wording that is cleared to use. Link to a stable version of the source where you can, or note the report version and the row or filter that produced the figure. Someone opening a live dashboard later should be able to find the November number without reconstructing your query.

Use these decisions consistently. **Use** means the wording matches the evidence and is cleared for this audience. **Revise** means the source supports a narrower or differently labeled statement. Record the revised line and have the owner confirm it before drafting. **Hold** means it is not cleared or the evidence is missing. **Split by audience** is useful when the investor list itself has tiers. If there are 2 versions, each needs its own review. Don't add a blurred screenshot, unnamed customer detail, or “just an internal link” to get around a hold.

Here is an example for Latchport, a fictional business. Source IDs stand in for internal links. The $17,400 and $18,600 figures are monthly recurring revenue, or MRR, under Latchport's own definition. They aren't booked revenue or cash collected.

| ID   | Candidate from Slack              | Source and owner                                                                                                                                                                | Cleared wording or decision                                                                                                      |
| ---- | --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| M-01 | “45 active accounts”              | Closed usage report USG-NOV-v2, analytics. 42 paid accounts with at least 1 production export in November, compared with 39 in October. 3 test accounts explain the difference. | Revise to 42 active paid accounts, up from 39. Keep the activity definition.                                                     |
| M-02 | “$18.6k revenue”                  | Month-end recurring revenue schedule FIN-NOV-v3, finance. $18,600 MRR at November 30 and $17,400 at October 31, both in USD on the same basis.                                  | Revise to $18,600 MRR, compared with $17,400. Don't call it revenue.                                                             |
| P-01 | “Export launched”                 | Rollout record REL-117, product. New scheduled export was enabled for 2 pilot accounts in November. Manual export already existed.                                              | Revise to opened the scheduled export pilot to 2 accounts. No customer names.                                                    |
| P-02 | “Onboarding was slow”             | Onboarding review OPS-38, operations. 3 of 5 new customers completed setup within 7 days, against a target of 5. All 5 had a full 7-day observation window by November close.   | Use the miss and the approved December plan to walk through setup with customers who didn't finish on time. Don't claim a cause. |
| S-01 | “Buyer signing next week”         | Sales owner confirms no signed agreement as of November 30. Prospect name isn't cleared.                                                                                        | Hold. Omit from signed outcomes and don't name the prospect.                                                                     |
| A-01 | “Can investors help with export?” | Founder decision ASK-NOV-01. Requests 2 introductions to finance leads who prepare month-end exports at B2B software companies, to learn how they check exports before close.   | Ask for introductions by reply. Don't imply either intro is already in motion.                                                   |

Both months count paid accounts with at least 1 production export and exclude test accounts. The rollout note counts 2 accounts with access to a new export option. Neither report establishes that the pilot drove the increase from 39 to 42.

Decide whether each number is a period total or a point-in-time value. In the example, active paid accounts are measured across the month and MRR is a month-end snapshot. A forecast can sit in a clearly labeled forward-looking section if the owner clears it. It shouldn't quietly fill a hole in the actuals column. If one month uses all accounts and the next month uses paying accounts only, have the owner rerun the previous period using the new definition or omit the comparison and say that the definition changed.

## Copy the template and draft a short email

Make the opening about the change that matters most, even if it is the lowlight. Put a small set of numbers together so a reader can compare periods. An ask should name the kind of help, the person who could provide it, and why now. A forwardable sentence is useful when it doesn't reveal anything beyond what the founder wants forwarded. Yonder's guidance sets out a repeatable structure with numbers, setbacks, next priorities, and specific requests. [Yonder's investor update template](https://yonder.vc/resources/investor-update-template/)

```text
Subject: [Company] investor update | [Month YYYY]

Hi everyone,

[The biggest change and why it matters.]

Numbers
- [Metric, unit, period, and comparable prior figure.]

Progress
[Verified change and its scope.]

Setback and next step
[Miss, its impact, and what the team will do.]

Ask
[What you need, why, and how someone can help.]

[Founder sign-off]
```

Here is the draft the fictional claim sheet supports:

> **Subject: Latchport investor update | November 2026**
>
> Hi everyone,
>
> More paid accounts exported data in November, but we missed our onboarding target. In December we're looking at where new customers pause before they finish setup.
>
> **Numbers**
>
> - 42 paid accounts ran at least 1 production export in November, compared with 39 in October.
> - Month-end MRR was $18,600 at November 30, compared with $17,400 at October 31. Both figures are in USD.
>
> **Progress**  
> We opened the scheduled export pilot to 2 accounts.
>
> **Setback and next step**  
> 3 of 5 new customers completed setup within 7 days, against our goal of 5. We'll walk through the steps with customers who didn't finish on time to understand where they paused.
>
> **Ask**  
> Could you introduce us to 2 finance leads who prepare month-end exports at B2B software companies? We'd like to see how they check exports before close. An introduction by reply would help.
>
> Thanks,  
> Latchport founder

Map the numbers to M-01 and M-02, progress to P-01, the setback and response to P-02, and the ask to A-01. Check the opening against the same rows. S-01 stays internal with its reason for omission.

## Use Carl for wording, if the inputs are cleared

You can fill the template manually. That is the simplest choice if the founder is already writing each line while checking the source, or if you cannot use the chosen model with the material. Carl is a live, open source Slack agent that can reply to a DM or a mention in a channel thread. Its documentation describes conversation context, including that it can include recent messages from the channel you're viewing in split view if the app has access. A DM and a restrictive prompt are not access controls. Use a fresh, approved test conversation outside sensitive channel context and keep other material out of reach. If the deployment or its model handling isn't cleared for the evidence, draft manually. [Carl's Slack context docs](https://github.com/hirecarl/carl/blob/main/apps/agent/README.md#slack-context-and-memory) · [Carl's data handling](https://github.com/hirecarl/carl/blob/main/PRIVACY.md)

Start with fictional rows. In a DM to Carl, paste the cleared wording and row IDs, not names, reports, or private links. This workflow doesn't need billing, analytics, CRM, or email connections. Leave recipients and attachments out of the input.

```text
Draft the [company] investor update for [month] using only the supplied rows.
Omit Hold rows. Use Revise rows only with approved wording.
Preserve values, units, dates, definitions, and the approved ask.
Do not calculate growth, turn a pilot into a launch, or infer causes.
Return 1 draft and a separate sentence-to-row list with gaps and conflicts.
Keep row IDs out of the email. Don't use tools, send or schedule.
```

![Three sample claims follow different paths. The closed report replaces 45 with 42 active paid accounts, the rollout record narrows a launch to 2 pilot accounts, and an unsigned deal stays out.](img/investor-update-from-slack/claim-decisions.svg)

## Review the draft and decide what to repeat

Open the source record beside the draft. Read numbers aloud with their units and dates, and actually click through at least to the place where each value was approved. Then read only the draft as a recipient would. Does “launched” imply more than the rollout record says? Does “we'll” sound like a date promise the team hasn't made? If you change a sentence during review, update its claim row and recheck the change before treating that version as final.

Have the founder review the exact recipients, subject, body, and attachments as a separate step. This is especially important when broad investor updates and smaller board updates refer to the same month. A clean investor draft should not contain a private link, evidence IDs, unresolved placeholders, or an attachment intended for a different group. Keep the reviewed draft in the approved internal location until the founder decides what happens next.

Do the first live draft manually. If assembling notes is the recurring problem, a Slack Workflow Builder workflow can start on a schedule and send an internal message on eligible paid workspaces. Use a generic intake reminder, not a workflow that posts actuals or tries to deliver the finished email. Send a test reminder to the intended internal reviewers and check who receives it before repeating it. If an automated reminder doesn't help inputs arrive on time, give the missing rows a named owner instead. [Slack's Workflow Builder setup](https://slack.com/help/articles/17542172840595-Build-a-workflow--Create-a-workflow-in-Slack)

| What went wrong                                                        | What to do next                                                                                                                                                                  |
| ---------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A report changes after you copied it.                                  | Record the new version and check every draft sentence that used the old one. If it was previously shared, have the founder decide whether the correction needs to be called out. |
| A reviewer can't open a source link.                                   | Ask the owner for access or an approved extract. Don't widen access just to get through review. Hold the claim if nobody can verify it.                                          |
| The draft adds new entities or a polished but unsupported explanation. | Remove that wording, replace it with a cleared line, and rerun the fictional test before using the workflow again.                                                               |
| The month closes without a key figure.                                 | Assign an owner to resolve it. If the founder chooses to proceed, say that the figure is pending instead of carrying over last month's value.                                    |

Use the same fictional fixture to compare a manual draft with Carl's version. The automated draft should preserve every approved number and period, omit the unsigned deal, keep the 2-account pilot scoped, and give reviewers a usable match from each claim to its row. Follow that with a deliberately missing comparison to see whether it leaves a gap instead of guessing. If fixing the draft takes longer than writing it or it repeatedly introduces unapproved material, keep the manual template. If it saves time without creating additional review work, use it for the wording pass and keep the same checks.

Use the [Slack thread summary checklist](/guides/slack-thread-summary) to pull out decisions, not to determine financial results. If you need a count of shipped work for an approved source pack, run a [Linear issue digest](/guides/linear-slack-summary) and verify the underlying issues.

Before pasting approved facts into a bot conversation, also use the [Slack AI bot permission review](/guides/slack-ai-bot-permissions) to check who can see the reply.

## FAQ

### How often should a startup write an investor update?

Monthly is a reasonable starting point for pre-seed and seed teams. Quarterly may work for a more established company. Pick a cadence you can sustain and keep any reporting commitments you already have. If investors need to know about a time-sensitive issue, the monthly draft isn't a reason to wait. [Yonder's guidance on cadence](https://yonder.vc/resources/investor-update-template/)

### Which numbers should I put in the draft?

Use the few measures that show the company's financial health and operating progress. For a subscription business, MRR and an activity or retention measure may tell different parts of the story. Finance can confirm which cash, burn, or runway figures are useful and how they're defined. Keep the periods and definitions consistent across updates. [Visible's investor update FAQ](https://visible.vc/blog/investor-updates-faq/)

### What if the month went badly?

Lead with the result if it's the main thing investors should know. State what missed and by how much, then say what you're doing and what is still unknown. Don't fill a blank cause with the explanation that got the most reactions in Slack. An honest next step is more useful than a confident prediction you can't support. [Visible's investor update FAQ](https://visible.vc/blog/investor-updates-faq/)

### Should I attach a deck?

Put the main points in the body so the update works without an attachment. Use a chart or deck if it answers a question the email can't, such as showing how activation changed across several cohorts. Check the attachment separately for data, dates, and the audience allowed to see it. [Visible's guidance on email versus a deck](https://visible.vc/blog/investor-updates-faq/)
