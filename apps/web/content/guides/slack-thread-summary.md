# How to get a Slack thread summary that tells you what to do next

A useful Slack thread summary answers 3 questions. What did we decide? Who is doing what? What's still unresolved? A general recap is enough to get oriented, but a handoff needs those distinctions. If the thread never named an owner, the summary should say that instead of guessing.

## Get a quick recap with Slack's built-in summary

Open the thread and select **Summarize** at the top if the control is available. That's the simplest option when you just want the gist. Slack lists conversation summaries on Pro, Business+ and Enterprise+, and availability can also depend on your role and admin settings. [Slack's guide to AI features and thread summaries](https://slack.com/help/articles/25076892548883-Guide-to-AI-features-in-Slack)

### Decide whether the result is for you or for the next person

| Your aim                                | Start here                                                         | What you need to verify                                                  |
| --------------------------------------- | ------------------------------------------------------------------ | ------------------------------------------------------------------------ |
| Catch up on a single discussion         | Open that thread and use Slack's built-in summary if available     | Open its sources before treating a bullet as a decision                  |
| Update several people who weren't there | Draft a short, structured handoff from the source thread           | Check the latest decision, owners, dates, and what the audience can read |
| Understand activity across a channel    | Choose a channel summary and its time window                       | Read the original decision threads for individual commitments            |
| Reconcile issue states across a tracker | Use a read-only issue digest instead of summarizing Slack messages | Confirm states and owners against issue links                            |

Slack's native summaries are on-demand. Its thread and channel summaries have separate controls. A built-in thread summary is temporary and isn’t automatically posted for the team. For a handoff, decide what actually needs to be shared. Someone who joins tomorrow needs the current decision and the next check, not a recap of every idea the team rejected. [Slack's summary controls](https://slack.com/help/articles/25076892548883-Guide-to-AI-features-in-Slack) · [Slack's data handling for summaries](https://slack.com/help/articles/28310650165907/Security-for-AI-features-in-Slack)

![Use a native summary for quick orientation, a structured handoff to transfer work, and the original source to verify anything the team will act on.](img/slack-thread-summary/recap-or-handoff.svg)

## Ask Carl for a handoff in the same thread

Use this route if you'd rather ask a specific question and get a reply the other people in the thread can see. With Carl present in the channel, reply inside the thread and tag `@Carl`. That gives Carl the original message and recent replies. If it's a long thread and an older reply matters, paste the relevant detail into your request instead of assuming it was included. [Carl's Slack context docs](https://github.com/hirecarl/carl/blob/main/apps/agent/README.md#slack-context-and-memory)

```text
@Carl Summarize this thread for the person taking over tomorrow. Separate confirmed decisions, action items and open questions. For each action item, include the owner and due date only if the thread says them. Write “not assigned” or “not set” when missing. Flag any later reply that reverses or qualifies a decision. Quote the relevant lines if they conflict. Do not post outside this thread.
```

When the goal is narrower, ask a narrower question. For example, ask “Did we approve the rollout or just agree to test it?” That gives the person taking over a clearer answer than an undirected recap of every suggestion.

### Tell Carl what counts as an answer

Give the role and scope first. “Handoff for the launch owner” is more useful than “summarize everything” because it names the person who will act on the result. Follow it with the specific evidence you want. If a date or owner is missing, say how to mark the blank. Ask the bot to separate what the group agreed from what still needs agreement. Carl includes the original message and recent replies when you tag it in a thread. For a long discussion, check that the important source replies were in scope. Carl documents that a Slack message link from the same channel can include its thread. [Carl's documented Slack context](https://github.com/hirecarl/carl/blob/main/apps/agent/README.md#slack-context-and-memory)

Before reading the response, write down 2 things you know the thread says and 1 detail that is absent. On a first run, don't give those answers in the instruction. Use them as a scorecard afterward. If the result includes an unsupported name or date, find the source reply before correcting it. If there is no such reply, mark the field unresolved. A second attempt can use the missing permitted excerpt, but its result doesn't count as proof that the bot originally read it.

Save the parent message and the permalink of any decision that overturned an earlier statement. Keep them close to the recap. A decision made 20 replies ago can be the right starting point and the wrong final answer. Make it easy for the next reader to inspect what changed.

## Check the reply before using it as a decision record

1. **Check the latest explicit decision.** “We could” and “let's do it” are different. On desktop, open **More details** in Slack's built-in summary to inspect the source messages. Read the replies after the cited message, too. If a later reply withdraws approval, mark the decision as withdrawn instead of listing both versions as active.
2. **Check assignments.** Someone asking a question or explaining a problem did not necessarily volunteer to fix it.
3. **Check dates.** Copy the actual deadline. If the source only says “Friday,” verify the date before putting it into a tracker.
4. **Check the audience.** A reply in a thread is for the people who can see that thread. Don't paste material from a different conversation unless the audience is allowed to see it.

Test with these fictional replies before using the output as a record.

- **Rina:** “Should we include the billing team in the first test?”
- **Omar:** “Keep the current rollout scope for the test. Write the test plan before anyone asks for sign-off.”
- **Rina:** “Who signs off on the test plan?”

An acceptable response would look like this. The thread never assigned a writer or set a due date. It did not approve the proposed change to scope.

```text
Confirmed decision
Keep the current rollout scope for the test.

Action items
Write the test plan | Owner: not assigned | Due: not set

Open questions
Who signs off on the test plan?
```

Now imagine the person authorized to decide adds, “Hold the test until legal signs off.” The next handoff should preserve the agreed test scope and say execution is on hold pending legal sign-off. The later reply did not change the scope. If nobody singled out a test-plan owner, keep that field unassigned. Check those details in the thread before adding anything to a tracker.

If the thread summary will feed a [draft investor update](/guides/investor-update-from-slack), treat it as a lead to verify. Use approved reports or release records before converting a Slack comment into an external claim.

A channel recap answers a different question about many conversations in a time window. Use a thread summary for one decision and verify it against the original replies. [Slack’s thread and channel summary controls](https://slack.com/help/articles/25076892548883-Guide-to-AI-features-in-Slack)

![In the example thread, the billing suggestion is not accepted. The team keeps the test scope, and a later legal hold blocks execution without changing the scope.](img/slack-thread-summary/decision-superseded.svg)

## Review an answer the team could actually use

Imagine that the test still has the same scope, but legal has halted execution. Use this review card on the second summary. The goal is to catch mistakes that would change what people do tomorrow morning.

| Field                   | Accept                  | Correct before sharing                                              |
| ----------------------- | ----------------------- | ------------------------------------------------------------------- |
| Test scope              | Keep the current scope  | “Include billing” was suggested but not accepted                    |
| Start condition         | Wait for legal sign-off | “Approved to launch” overstates the conversation                    |
| Test plan writer        | Not assigned            | Mentioning an author or question asker doesn't create an assignment |
| Due date                | Not set                 | Don't supply the next convenient Friday                             |
| Sign-off responsibility | Unclear in the thread   | Don't pick a person based on their role without evidence            |

If a teammate later volunteers to write the test plan, update only that action. The scope and hold still stand. And if another thread holds the actual legal sign-off, the current thread doesn't prove it. Use the other decision only when a human has checked it and the handoff audience is allowed to see the source. Otherwise leave the hold in place in the recap and give an owner the job of checking the separate source.

For the first shared handoff, have one participant read the result beside the thread. Ask whether they can find the source of each commitment in under a minute. Check whether a person who did not attend can tell what they may do now, what is blocked and who owes the next update. If they cannot, improve those lines before expanding the prompt to cover more threads.

### Use a different handoff for a different decision

Suppose the next reader is not the launch owner. They run the support shift and only need to know whether to tell customers the test is starting. The useful handoff is shorter: “No start date approved. Current test scope is unchanged. Wait for legal sign-off before telling customers it is underway.” Link the original hold. Don't include guesses about what legal will say. If the thread itself contains sensitive discussion, give support the approved status and the name of the person who can verify it rather than copying the whole thread.

For a decision log, add one more line stating who confirmed the decision and when. If a reader sees the summary a day later, that time tells them which replies may have arrived after it was written. Review the source again before reusing the text in a release note. Keep the old recap only if it helps explain the history, and label it as superseded. Nobody should have to compare two contradictory summaries to find out which one governs the work.

## Fix the failure you can see

| Problem                                                     | Check or change                                                                                                                                                                                                                                           |
| ----------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| No built-in summary button                                  | Open the actual replies, then check whether the plan includes conversation summaries and whether the admin permits them for the tester. [Slack feature access](https://slack.com/help/articles/28244420881555-Manage-access-to-AI-features-in-Slack)      |
| The prompt has no response from Carl                        | Check the installed app and its access to the pilot channel. Try a short mention inside the same thread before broadening the request. [Carl's message context](https://github.com/hirecarl/carl/blob/main/apps/agent/README.md#slack-context-and-memory) |
| The summary omits a much older reply                        | Check the source replies directly. If needed, add the relevant authorized excerpt to a narrower prompt. Don't treat omitted material as absent from Slack.                                                                                                |
| Some of the source messages aren't available to a recipient | Keep restricted context in its original conversation and share only the approved conclusion.                                                                                                                                                              |
| The thread became irrelevant after a new decision           | Add a time or latest-source note and recheck the handful of lines that actually changed.                                                                                                                                                                  |

When moving the recap into a ticket or document, preserve the original thread link, the current decision, and the next owner. If you have no decision yet, write “no decision recorded” rather than turning a list of options into a plan. Send a concise correction back to the intended team if you notice a material error after sharing.

For a team that needs updates collected rather than reconstructed, use the [async standup workflow](/guides/async-standup-in-slack). Start your first agent pilot with the [Slack AI agent guide](/guides/slack-ai-agent) if you still need to choose a reviewable thread.

## FAQ

### Where is the Summarize button for a Slack thread?

Open the replies and look at the top of the thread, not in the channel summary menu. If the button isn't there, check that your plan includes conversation summaries and that admins allow the feature for you. On desktop, use **More details** to inspect source messages. [Slack’s current summary instructions and plan availability](https://slack.com/help/articles/25076892548883-Guide-to-AI-features-in-Slack)

### Can Carl summarize a whole Slack workspace?

The documented thread workflow reads an original message and recent replies that Carl can access. It is not a workspace export or a guarantee that every old reply is in context. For a wide catch-up, narrow your request to a specific thread and provide any missing material you're allowed to share. [Carl's context docs](https://github.com/hirecarl/carl/blob/main/apps/agent/README.md#slack-context-and-memory)

### Do I need Linear or GitHub to summarize a thread?

No. A thread handoff uses Slack context. A report that reads issue state is a different workflow. See [how to summarize Linear issues in Slack](/guides/linear-slack-summary).

### Can I run Carl on my own Cloudflare account?

Yes. Start with the [self-hosted Slack AI bot guide](/guides/self-hosted-slack-ai-bot). The Slack app needs access to the relevant conversation, and your configured model provider processes the context sent for the task. [Carl privacy notes](https://github.com/hirecarl/carl/blob/main/PRIVACY.md)
