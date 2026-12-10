# Sales to customer success handoff template for Slack

A Closed Won alert tells customer success a deal moved. A good Slack handoff answers 3 questions: what did the customer buy, what can the new owner safely promise, and who takes the next step? Link the signed source, separate disputed items from the committed scope, and give the receiving owner a chance to accept or send back the brief.

## Know which handoff you are trying to finish

The goal is not to move a message from one channel to another. It is to give a new owner a current account plan they can defend. A Slack post can tell customer success that an account is ready to review. Acceptance tells sales who now owns kickoff and which promises still need resolution. Keep those signals distinct.

Set a default handoff owner on each side before deals close. Sales prepares the source links and verifies what was communicated. Customer success checks the scope and readiness, then accepts or returns the brief with a specific missing item. If the recipient is covering several segments, tell them which queue or pipeline the account came from so the right person can take it. Record the names rather than assuming whoever sees the notification is responsible.

Choose the timeframe that matters for this customer. A buyer might need a first admin trained by next Wednesday. That is more useful than “high priority onboarding.” If the buyer's goal is to have their first 20 reports ready before a review, write that as a target unless the contract turns it into a commitment. The new owner then knows what success looks like without inheriting an unsupported deadline.

![Sales sends source-backed scope, customer success explicitly accepts the next milestone, and the CRM or onboarding record tracks kickoff.](img/slack-sales-cs-handoff/source-to-kickoff.svg)

## Copy this signed-deal handoff

Use an internal Slack channel or deal room. Link the CRM record and scoped documents instead of pasting pricing, contract text, or private call notes where they don't belong. Asana's post-sales handoff template similarly distinguishes the signed scope from the context customer success needs to onboard the account. [Asana post-sales handoff template](https://asana.com/templates/post-sales-handoff)

```text
Account and signed scope: [CRM link, signed order version and source]
Account executive: [name] | Customer success owner: [name or pending]
Why they bought: [goal in the buyer's terms, with a source]
First proof of value: [what the customer wants to see and by when]
People to involve: [champion, sponsor, implementation contact if known]
Commitments: [what was promised, by whom, date, and source]
Still open: [requested, discussed, or disputed items with an owner]
Kickoff: [proposed date, prerequisites, and who will introduce whom]
Acceptance: [CS owner confirms scope, gaps, and next step in this thread]
```

### Put each detail where the next person can find it

| Place                 | Put here                                                      | Leave elsewhere                                         |
| --------------------- | ------------------------------------------------------------- | ------------------------------------------------------- |
| Slack handoff thread  | Short brief, source links, missing items, explicit acceptance | Full order text, payment details, private call notes    |
| CRM deal record       | The closed deal, owner and linked signed version              | Running kickoff checklist if a separate project owns it |
| Onboarding plan       | Dates, dependencies, owner for each milestone                 | Speculation about sales promises                        |
| Customer introduction | Agreed scope, named contacts, confirmed next action           | Internal disputes and unresolved proposed work          |

Use the same account identifier on the brief and CRM record. Two customers with similar names can have different signed scopes. Learn which source is authoritative for dates at your company. If the signed order gives a delivery window and the sales note gives a particular day, make the difference visible rather than picking the date that sounds most precise.

Before posting, have someone with the receiving owner's access open the approved sources. A link can keep details out of Slack without making the documents accessible to the person taking over. If the source cannot be shared with the whole channel, leave it in the appropriate system and grant the receiver access there under the normal process.

## Sort promises before customer success takes over

| Evidence you have                                         | How to label it                                                                                                    |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| Present in the signed order or statement of work          | **Signed scope**, linked to the source version.                                                                    |
| Communicated by sales but not present in the signed scope | **Communicated, needs review**. Name who must resolve it before it becomes part of the kickoff plan.               |
| Raised in discovery without an agreement                  | **Requested, not agreed**. Capture the reason it matters so customer success can ask the right follow-up question. |
| Nobody can find an authoritative source                   | **Unverified**. Keep the claim out of any customer-facing note until someone checks it.                            |

For example, "We discussed importing your historical data" is not "we committed to finish the import by kickoff." Record what the account executive actually said and who will clarify the scope. That is more useful than silently dropping the detail or letting it become an onboarding promise by repetition.

### Write an exception the sales owner can resolve

For a requested import, capture the outcome the customer needs, what was said, and the next check. For instance, “Buyer asked whether 6 months of historical data could be available during the first training. No matching commitment in order v3. Pat to confirm the proposal and reply by Friday.” That is a usable action. A bare “import TBD” makes the new owner reconstruct both the request and its possible impact.

If an agreement from sales appears to differ from the signed scope, don't quietly change either record. Keep the two sources separate. Ask the appropriate sales or contract owner to clarify how your team should handle it. Record that resolution before anybody repeats the claim to the customer. If the unresolved item doesn't block all onboarding, the receiving owner can accept the agreed portion and note the hold on the rest.

## Pass ownership, not just notes

1. The account executive posts the brief, tags the named customer success owner, and points out any gap that would block a kickoff.
2. The customer success owner replies with what they accept, the next milestone, and which questions they still need sales to resolve. If there isn't an assigned owner yet, route it to the person who owns the customer success queue.
3. The person responsible for the introduction takes the next step once it is ready. Save the confirmed owner, plan, and links in the CRM or onboarding tracker. Keep internal comments separate from the external introduction.

If you already use HubSpot's Slack integration and an eligible Professional or Enterprise subscription, you can have a deal-based workflow post a Closed Won alert to prompt the account executive to fill in the brief. Don't mistake the alert for an accepted transfer. See the [HubSpot Slack integration guide](/guides/hubspot-slack-integration) and [HubSpot's workflow notification settings](https://knowledge.hubspot.com/integrations/manage-your-notifications-in-slack).

If Carl is installed, use it to shape the brief from approved excerpts. Ask for signed commitments, communicated items to check, and open kickoff questions to stay separate. No CRM connection is needed for this draft. Read the resulting brief against the signed scope before posting the handoff. [Carl's documented Slack context](https://github.com/hirecarl/carl/blob/main/apps/agent/README.md#slack-context-and-memory)

### Keep automation focused on the one event that starts the review

If you use an eligible HubSpot workflow, choose a deal-based workflow for the intended pipeline and use a deal stage change into Closed Won to start it. A stage change after the workflow is turned on is different from selecting every deal currently in that stage. Check your enrollment options so old closed deals don't become new handoffs. [HubSpot event enrollment](https://knowledge.hubspot.com/workflows/set-event-enrollment-triggers)

In the workflow editor, select **Integrated apps → Slack → Send a Slack notification**. Choose the approved internal channel under **Send notification to channels**. A private channel won't appear in the picker until the HubSpot app is added there. Keep the notification to a deal reference, enough context to identify it, and a request for the account executive to post the brief. Keep pricing and contract details in the source record. [HubSpot's Slack notification steps](https://knowledge.hubspot.com/integrations/manage-your-notifications-in-slack) · [HubSpot workflow actions](https://knowledge.hubspot.com/workflows/choose-your-workflow-actions)

Use a synthetic deal in a pilot route. First make an unrelated edit before the record is won. That edit should not open a handoff if your trigger is the stage change. Move the test record to the intended stage and verify the link and destination. Then have the account executive fill the brief and have the receiving owner accept it. You have 2 outcomes to record: the notification arrived and a person took responsibility. Don't let delivery count as both.

## See what the new owner should actually say

In a fictional account, the signed order includes 1 admin training session. The buyer asked for historical data import at kickoff, but the deal notes don't show a commitment. The sales owner should link the signed training item and mark import as **Requested, not agreed**, with a named person to check. The receiving owner's reply could say: “I accept the training handoff and own kickoff. Pat will verify the import request by Friday. We won't commit to it in the introduction.” If no owner accepts, leave the transfer pending. This is a sample internal exchange, not client history.

## Work the training and import example through kickoff

The fictional buyer wants 3 admins trained before their first internal review. The order includes 1 admin training session, not a separate session for each admin. Customer success can plan to invite the 3 admins to the included session, then ask the buyer to confirm who should be present. The unresolved import remains a separate question because it changes what data will be ready for the training. The opening note can promise a training-planning conversation without promising imported data.

Suppose Pat checks the source on Friday and finds that the buyer only asked for an estimate. Update the account plan to say import was requested and not included. Next, ask the receiving owner to confirm whether the buyer still wants a separate import discussion. Record that Pat finished checking and that somebody owns the follow-up. Don't leave the old “unverified” note as the only evidence about what happened.

![The signed order includes one training session. The data import was only requested, so a named owner checks it before any customer promise.](img/slack-sales-cs-handoff/commitment-check.svg)

## Test the handoff with an incomplete deal as well as a clean one

Run one test where the signed scope, receiving owner and next step all exist. Check that the account is accepted, the kickoff owner is named, and the CRM or tracker records the result. Run another test where the kickoff date was proposed but no recipient accepted it. The status should remain pending. Identify who updates sales or the buyer while the gap remains. If the team has been treating the alert as acceptance, this test shows exactly which person is missing.

In the first week, track how many briefs reach a named owner and how often the owner opens them with all source links working. Review briefly with both teams. If the same field always goes unanswered, decide whether it should be optional or collected earlier. If new owners keep asking for the same missing prerequisite, move that question into the sales checklist instead of adding another Slack reminder.

For decisions buried in a long discussion, extract the questions with the [Slack thread summary guide](/guides/slack-thread-summary), then verify them against approved account records. If you need a predictable set of fields, use a [Slack Workflow Builder form](/guides/slack-workflow-builder-form).

## FAQ

### What belongs in a sales-to-customer-success handoff?

Include the buyer’s outcome, signed scope, known commitments, the unresolved questions, and a named receiving owner. Keep unsourced expectations out of the customer introduction and link evidence in the CRM or onboarding tracker. [Asana handoff fields](https://asana.com/templates/post-sales-handoff)

### When should sales hand the account over?

Prepare deal context and identify the customer success owner before close. Transfer ownership after the signed scope is available and the receiving owner accepts, before the customer introduction. If the deal is Closed Won but the signed source or receiving owner is missing, keep the transfer pending. A Slack alert starts the checklist. The receiving owner's documented acceptance closes it. [Post-sales handoff template and timing](https://asana.com/templates/post-sales-handoff)

### Should the customer join the internal handoff thread?

No. Use the thread for internal scope and ownership checks. Send a separate introduction with the agreed next step after the customer success owner has reviewed it.
