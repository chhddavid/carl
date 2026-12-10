# Create a Slack app from a manifest

Use a Slack app manifest when you want to review the bot name, permissions and events together before installing it. Slack accepts YAML or JSON. Pasting a valid manifest creates the **configuration**, not the installed bot token or the code that handles events. Start with one posting scope in a development workspace, then prove it can post only where you expect before adding more. [Slack app manifests](https://docs.slack.dev/app-manifests/) · [Slack editor and install setup](https://docs.slack.dev/app-manifests/configuring-apps-with-app-manifests/)

## Know which layer you are changing

| Layer                  | What it contains                                                                               | What proves it works                                                                     |
| ---------------------- | ---------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| App manifest           | The bot's display settings, requested OAuth scopes, and any event or interaction configuration | Slack accepts the file and the saved configuration matches it.                           |
| Workspace installation | A particular workspace's authorized grant and bot identity                                     | The installed token belongs to that workspace and authorizes the intended narrow action. |
| Runtime                | The code, environment and credential references for the app                                    | A controlled request takes the expected route and the intended Slack action succeeds.    |

A small manifest is useful when someone needs to review why the bot received a new scope. It is also a way to create a matching development app without copying production secrets. Use separate app installs and store their credentials distinctly. If a valid file also points the dev app at a production event URL, fix the configuration before running it. The manifest describes an endpoint but doesn't provision or test it. [Slack's manifest setup and reuse guidance](https://docs.slack.dev/app-manifests/configuring-apps-with-app-manifests/) · [Slack's manifest field reference](https://docs.slack.dev/reference/app-manifest/)

![A valid Slack app manifest configures the app, a workspace install grants scopes, and a runtime test proves what the app actually does.](img/slack-app-manifest/manifest-install-runtime.svg)

## Start with a bot that can post to an approved channel

This example describes a bot that can send a message if the installed bot is in the destination channel. It doesn't subscribe to messages, read channel history, or start a server.

```yaml
display_information:
  name: Team Test Bot
features:
  bot_user:
    display_name: Team Test Bot
oauth_config:
  scopes:
    bot:
      - chat:write
```

Check the properties against the [Slack app manifest reference](https://docs.slack.dev/reference/app-manifest/). The `chat:write` scope authorizes sending messages as the app. It doesn't make the bot a member of every channel. Avoid requesting `chat:write.public` just to make a local test pass. Invite the app to a channel where you intend it to post. [Slack chat:write](https://docs.slack.dev/reference/scopes/chat.write/) · [Slack's message-posting API](https://docs.slack.dev/reference/methods/chat.postMessage/)

### Keep the JSON and YAML versions equivalent

If your review system uses JSON, the same posting-only manifest can be represented like this.

```json
{
  "display_information": { "name": "Team Test Bot" },
  "features": { "bot_user": { "display_name": "Team Test Bot" } },
  "oauth_config": { "scopes": { "bot": ["chat:write"] } }
}
```

Choose one active representation for the repository or team settings. Compare the parsed values instead of reviewing YAML indentation and JSON braces line by line. If you use Slack's manifest APIs, check the selected method and documented input format. The app configuration token used to validate an app definition is separate from the installed bot token used later. The update method replaces the full configuration when it succeeds, so send preserved fields along with the intended change. A one-field object isn't a safe partial patch. [Manifest validation method](https://docs.slack.dev/reference/methods/apps.manifest.validate/) · [Manifest update method](https://docs.slack.dev/reference/methods/apps.manifest.update/)

## Create and install the app

1. Open [Slack app settings](https://api.slack.com/apps), select **Create New App**, and choose **From a manifest**.
2. Select your test workspace, paste the YAML or equivalent JSON, and resolve any inline validation errors. Review the app name and permissions on the summary before creating it.
3. In app settings, open **OAuth & Permissions** and install the app to the workspace if you have permission. If the workspace requires app approval, ask its app manager to review it. App creation and app installation are separate.
4. Save the Bot User OAuth Token in the environment or secrets store your code uses. Don't put it in the manifest, a Slack message, or a commit. Invite the app to your test channel before using it there. [Slack's app setup quickstart](https://docs.slack.dev/app-management/quickstart-app-settings/) · [Slack installation and approval](https://slack.com/help/articles/202035138-Add-apps-to-your-Slack-workspace)

If the job is replying to `@mentions`, add the `app_mentions:read` scope and subscribe to the `app_mention` bot event. Use a configured request URL or the transport documented by your app. An event subscription by itself doesn't do the work. Your app still needs to receive the event and post a reply. DM messages use the `message.im` bot event and `im:history`, not `app_mention`. [Slack App Home](https://docs.slack.dev/surfaces/app-home/) · [Slack mention events](https://docs.slack.dev/reference/events/app_mention/) · [Slack Events API](https://docs.slack.dev/apis/events-api/)

### Add one new capability at a time

If you want the test bot to handle mentions, write the expected event and endpoint in the change review. For HTTP events, check the request URL belongs to the test environment and follow Slack's verification requirements. For a Socket Mode app, use its documented connection instead of a placeholder HTTP URL. A manifest can describe the right event and still fail at runtime because the wrong handler is deployed. For HTTP delivery, verify Slack's request signature and respond within three seconds. For Socket Mode, acknowledge the envelope on the WebSocket; HTTP request signatures are not part of that delivery. In either case check the actual handler before expecting a threaded reply. [Slack Events API](https://docs.slack.dev/apis/events-api/) · [Slack Socket Mode](https://docs.slack.dev/apis/events-api/using-socket-mode/) · [Slack request verification](https://docs.slack.dev/authentication/verifying-requests-from-slack/)

## Keep the manifest and the installed scopes in sync

After changing a manifest, check the installed version, not just what the editor shows. Changes that add scopes need a reinstall for existing installations to receive them. To edit the browser copy, use **App Manifest** in the app settings sidebar. If you use Slack CLI, check `manifest.source` in `.slack/config.json`. With `local`, the project manifest is the source. With `remote`, update it in app settings. If you've edited only the browser copy while using a local manifest, run `slack manifest diff` before accepting an overwrite prompt. The Slack CLI can also sync in either direction. Decide which copy should win and review the diff before syncing, especially if one copy changes the event URL. [Slack CLI’s September manifest sync release](https://docs.slack.dev/changelog/2026/09/15/slack-cli/) [Slack manifest updates and ownership](https://docs.slack.dev/app-manifests/configuring-apps-with-app-manifests/) · [Slack CLI manifest diff](https://docs.slack.dev/tools/slack-cli/reference/commands/slack_manifest/)

### Use the diff to decide what to retest

| Proposed change                            | What to verify                                                                                                                                            |
| ------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Rename the bot                             | Check that the display change is the only intended difference and that the same installed identity posts the test.                                        |
| Add one bot scope                          | Reinstall or reauthorize the affected development install, then test the capability that requires it.                                                     |
| Remove one bot scope                       | Verify the old credential no longer has the scope by revoking it or uninstalling as appropriate. Don't assume the saved configuration changed old tokens. |
| Add an event using a scope already granted | Verify event delivery after updating. A changed subscription is not by itself evidence that a fresh grant is required.                                    |
| Switch the event endpoint                  | Verify the new endpoint on the correct transport, then send a new controlled mention and check the actual receiver.                                       |

Review costs of a mistaken configuration change before promoting it. A cosmetic rename is not a reason to interrupt working installations. A permission change might be. If you use `apps.manifest.update`, inspect its `permissions_updated` signal and compare the actual installation. Slack can also set that signal after a redirect URL change that does not need a reinstall. Use it to decide what to inspect, then confirm the changed fields before asking users to reauthorize. [Slack manifest lifecycle and reinstall rules](https://docs.slack.dev/app-management/distribution/#when-to-reinstall)

## Test the app identity and destination separately

Use 2 disposable public channels, one with the app invited and one without it. With the installed bot token, call `auth.test` and confirm the workspace and bot identity. Then use `chat.postMessage` to send **Manifest pilot 01** to the joined test channel. Check the API result and confirm the message shows the intended bot identity. Repeat to the unjoined test channel. With only `chat:write`, the app should not post there. Check the failure without adding `chat:write.public`. These are expected results for a proposed test, not a live run. [Slack auth.test](https://docs.slack.dev/reference/methods/auth.test/) · [Slack message posting and channel access](https://docs.slack.dev/reference/methods/chat.postMessage/)

Before promoting a manifest, compare requested scopes, event subscriptions and endpoint URLs between development and production. Keep the token out of the config diff and check that any production event URL doesn't still point to the test app. For bot identity or token errors, see the [Slack bot token guide](/guides/slack-bot-token).

![Verify token identity, then compare an approved joined test channel with an unjoined one using the same installed bot.](img/slack-app-manifest/test-two-destinations.svg)

### Work through a change that appears to do nothing

Suppose the first version posts in a joined development channel and fails in an unjoined one as expected. Now the maintainer wants an answer when someone mentions the bot. They update the manifest with the mention scope and event, but their existing development install still doesn't reply. Check the actual route in order. Is the saved app the one in that workspace? Was the new scope authorized on that installation? Does the selected event transport reach the test handler? Is the handler posting with that app's bot token? The working first version proved the sending path. It didn't prove the event or the newly requested permission. [Slack mention events](https://docs.slack.dev/reference/events/app_mention/) · [Slack's rules on installed scopes](https://docs.slack.dev/app-management/distribution/)

After authorizing the intended change, tag the actual app in the joined channel and check for the new event. Ask the same tester to tag it in a thread, then confirm the visible reply appears under the expected parent. Retest the original unjoined channel control before expanding where the app can post. If delivery starts working but the response is absent, record the event ID and investigate the handler instead of opening the scope list again.

## Recover an app that doesn't match the manifest

If the editor rejects the file, check the indicated property against Slack's schema and validate again before reinstalling anything. If the editor approves it but the API says the scope is missing, verify which workspace's token the running service actually loaded. If the token identity is right, compare the installed scope with the current configuration. Fix the installation grant only when it disagrees. [Manifest schema and validation](https://docs.slack.dev/reference/app-manifest/) · [Manifest lifecycle](https://docs.slack.dev/app-management/distribution/)

If the local manifest unexpectedly overwrites a UI change, export or inspect the remote settings and compare them to the intended source. Review the diff before syncing again. Agree where people should make changes so the same setting isn't edited independently twice. If you use a template that generates a manifest through an SDK, review what the project generates rather than adding a second competing file. [Slack's local and remote behavior](https://docs.slack.dev/app-manifests/configuring-apps-with-app-manifests/) · [Slack app manifest formats](https://docs.slack.dev/app-manifests/)

Write the smallest useful record of the test. Include the manifest revision, workspace and app IDs, the joined and unjoined controls, and the expected and returned result. Keep the token out of the record. After a later change, repeat the particular control the change could affect. That gives the next maintainer evidence about the running installation, not just a copy of the JSON.

If you only need a fixed-channel endpoint rather than an event-driven bot, follow the [Slack incoming webhook setup](/guides/slack-incoming-webhook).

## FAQ

### Do I have to reinstall Slack after changing the manifest?

Reinstall the app in the affected workspace when adding scopes. Existing installations retain their current token permissions until reauthorization. If removing a permission, revoke the old token or uninstall the app in the affected workspace rather than assuming a saved manifest removes the grant. A display-name change doesn't need an app reinstall. This is a change to the app installation, not a reinstall of the Slack client. [Slack's manifest change and reinstall rules](https://docs.slack.dev/app-management/distribution/#when-to-reinstall)

### Is the signing secret the bot token?

No. The signing secret lets the app verify requests sent by Slack. The bot token authorizes Web API calls the app makes to Slack. Store and rotate them separately. [Slack request verification](https://docs.slack.dev/authentication/verifying-requests-from-slack/) · [Slack bot tokens](https://docs.slack.dev/authentication/tokens/)

### Does a valid manifest mean my production app will behave the same way?

No. Validate the file, compare it with the remote app settings, then check the actual workspace installation. On an authorized test app, a display-name-only change is a good control: the diff should not add any scopes or change the event route. If a scope difference appears, figure out whether local and remote were already out of sync before assuming the name edit caused it. [Slack CLI manifest commands](https://docs.slack.dev/tools/slack-cli/reference/commands/slack_manifest/) · [Slack's distribution and reauthorization rules](https://docs.slack.dev/app-management/distribution/)

### Can I use a manifest that already comes with an app?

Yes. Review its scopes and follow the project's deployment instructions. For an example with real HTTP event URLs and a test reply, see the [self-hosted Slack AI bot guide](/guides/self-hosted-slack-ai-bot). If the bot is installed but doesn't answer, use the [Slack bot troubleshooting guide](/guides/slack-bot-not-responding).
