# Where to find your Slack bot token

Open [Slack app settings](https://api.slack.com/apps), select the app you own or maintain, and go to **OAuth & Permissions**. If it isn't installed, add the bot scopes your feature needs and select **Install to Workspace**. After you authorize the intended workspace, return to **OAuth & Permissions** and find **Bot User OAuth Token** under **OAuth Tokens**. A standard bot token starts with `xoxb-`. Copy it straight into the secret store for the service that runs your bot. [Slack's installation guide](https://docs.slack.dev/app-management/quickstart-app-settings/) · [Slack's OAuth Tokens walkthrough](https://docs.slack.dev/apis/web-api/using-web-api-with-postman/)

If the only credential you see is an app-level token in **Basic Information**, you're in a different part of the app settings. That token can open a Socket Mode connection, but it doesn't let your installed bot call Slack's Web API. If **OAuth & Permissions** doesn't show a bot token at all, check the bot setup and the workspace installation before changing anything in your code. [Slack token types](https://docs.slack.dev/authentication/tokens/)

## Set up the app before copying the token

### 1. Pick a development workspace and a test channel

If you're starting fresh, choose **Create New App** in Slack app settings and create it from scratch or from the manifest for the project you actually plan to run. Use a development workspace where you're permitted to install the app. If an app already exists, confirm its name and app ID with its maintainer before changing scopes. The app ID identifies the configuration you're editing. It isn't the token or the bot ID you will later get from Slack. [Slack app settings walkthrough](https://docs.slack.dev/app-management/quickstart-app-settings/) · [Slack OAuth installation guide](https://docs.slack.dev/authentication/installing-with-oauth/)

Choose one test channel in advance and record its ID with the workspace you're expecting. Names like `#bot-test` can exist in staging and production. Put the workspace and channel together in the deployment notes so someone doesn't grab a channel ID from another environment. Start with a channel where a harmless test message won't trigger customer-facing automations or page anyone.

### 2. Add the scope that matches the first job

Under **OAuth & Permissions**, find **Scopes** and add `chat:write` under **Bot Token Scopes** for a bot that only needs to send a message to its test channel. Don't put it under **User Token Scopes** unless you intend to act as a consenting person. Ask a channel member with the appropriate permission to invite the app. You don't need `chat:write.public` for the invite-only test. That scope lets the app post to public channels it hasn't joined, which is a different requirement. [Slack's app scope walkthrough](https://docs.slack.dev/app-management/quickstart-app-settings/) · [Slack's channel posting rules](https://docs.slack.dev/reference/methods/chat.postMessage/)

If your first job is to **reply when mentioned**, there are 2 capabilities to check. The app needs the `app_mention` event subscription with the `app_mentions:read` scope to receive the mention, and `chat:write` to send its reply. It also needs a working delivery path for the event. An outbound-only notification job doesn't need a mention subscription just to post. [Slack's event and scope walkthrough](https://docs.slack.dev/app-management/quickstart-app-settings/)

### 3. Install or reinstall in the workspace you're testing

From **OAuth & Permissions**, start the install and read the workspace name and requested permissions on Slack's authorization screen before choosing **Allow**. In a workspace with approval controls, ask an app manager to review the request. Share the app name, the feature you're enabling, and why each new scope is necessary. A pending request isn't an installation. If you add a bot user to an existing app for the first time, install it to provision the bot token. If you add scopes later, reinstall in the relevant workspace so the actual grant includes them. Changing the app configuration by itself doesn't grant those scopes. [Slack workspace app approval](https://slack.com/help/articles/202035138-Add-apps-to-your-Slack-workspace) · [Slack's app distribution and scope rules](https://docs.slack.dev/app-management/distribution/)

![Flow from Slack app configuration to authorization in the intended workspace, secret storage, and a bot identity check.](img/slack-bot-token/install-and-verify.svg)

### 4. Set the secret where the running service can read it

Copy **Bot User OAuth Token** from **OAuth Tokens**, not the signing secret from **Basic Information**. Use the exact name your runtime or integration expects. For example, the Carl agent's self-hosting guide uses `SLACK_BOT_TOKEN` for the bot token and `SLACK_SIGNING_SECRET` for verifying incoming Slack requests. Those are separate values. Configure the secret in the actual deployment environment, then follow that host's process to load the updated configuration. Carl publishes its code and allows internal self-hosting under its current license. Each version also becomes available under the open source Apache 2.0 license 2 years after release. [Carl license](https://github.com/hirecarl/carl/blob/main/LICENSE) · [Carl's agent setup](https://github.com/hirecarl/carl/blob/main/apps/agent/README.md) · [Slack's signing secret guide](https://docs.slack.dev/authentication/verifying-requests-from-slack/)

Keep separate secret entries for staging and production. In deployment notes, record the app owner, which workspace authorized it, the secret name, and the identifier of the approved channel. Don't put the value in your manifest, source control, shell command arguments, screenshots, issue tracker, or logs. If a service says the token is missing, check whether the running process can see the secret by name. Printing the value won't tell you why the service loaded the wrong configuration.

## Which Slack credential do you actually need?

| Credential                             | What it's for                                                                                                  | When you need it                                                                                                                                                                                           |
| -------------------------------------- | -------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Bot User OAuth Token, normally `xoxb-` | Calls eligible Slack Web API methods as the bot for an installation.                                           | The app needs to send a message or perform another supported bot action. [Slack bot tokens](https://docs.slack.dev/authentication/tokens/)                                                                 |
| User OAuth token, normally `xoxp-`     | Acts on behalf of the consenting Slack user within the granted scopes.                                         | The feature genuinely needs to act as a person, or the method requires a user token. [Slack user tokens](https://docs.slack.dev/authentication/tokens/)                                                    |
| App-level token, normally `xapp-`      | Authorizes supported app-wide operations, including opening a Socket Mode connection with `connections:write`. | Your app receives Slack events over Socket Mode. You still need the bot token for bot replies. [Slack Socket Mode](https://docs.slack.dev/apis/events-api/using-socket-mode/)                              |
| Signing secret                         | Lets your server verify that a signed incoming HTTP request came from Slack.                                   | Your app receives Slack events or interactions over HTTP. It doesn't authorize outgoing API calls. [Slack HTTP request verification](https://docs.slack.dev/authentication/verifying-requests-from-slack/) |
| OAuth client ID and client secret      | Identify and authenticate your app during the OAuth code exchange.                                             | You're implementing the installation flow. The resulting bot access token is a separate credential. [Slack's OAuth code flow](https://docs.slack.dev/authentication/installing-with-oauth/)                |
| Incoming webhook URL                   | Lets the holder send messages to the destination authorized for that webhook. Treat the whole URL as a secret. | You only need to send notifications to a fixed destination and don't need general bot actions. [Slack incoming webhooks](https://docs.slack.dev/messaging/sending-messages-using-incoming-webhooks/)       |

The fastest way to choose is to start with the action. If your app receives a mention over HTTP and replies by calling Slack, you need both the signing secret and the bot token. If it receives the mention over Socket Mode instead, use the app-level token to open that connection and the bot token to reply. Event delivery and API authorization are separate checks even if both parts live in the same service. [Slack Socket Mode](https://docs.slack.dev/apis/events-api/using-socket-mode/) · [Slack request verification](https://docs.slack.dev/authentication/verifying-requests-from-slack/) · [Slack message posting](https://docs.slack.dev/reference/methods/chat.postMessage/)

## Worked example with mock data only

Say the Release Notes app should run in the development workspace and later send to that workspace's `#bot-test`. Its deployment record specifies `<EXPECTED_DEV_TEAM_ID>` and `<EXPECTED_RELEASE_NOTES_BOT_ID>`, both placeholders here. Slack's `auth.test` is an identity check. It requires no additional scopes and doesn't post. At installation time, run `auth.test` with the newly issued dev credential from a trusted process. Record its `team_id` and `bot_id` as the expected pair for that environment. Later run the same check from the deployed service using the token it actually loads. Record the IDs, not the credential. The bot ID in this check is the `bot_id` field, not `user_id` or the OAuth response's `bot_user_id`. [Slack auth.test examples](https://docs.slack.dev/reference/methods/auth.test/) · [Slack OAuth response fields](https://docs.slack.dev/authentication/installing-with-oauth/)

This mock snippet is only the relevant part of a hypothetical response. No Slack API call or message was made for this example.

```json
{
  "ok": true,
  "team_id": "<ACTUAL_OTHER_TEAM_ID>",
  "bot_id": "<ACTUAL_OTHER_BOT_ID>"
}
```

Even with `ok` set to `true`, neither identity matches the deployment record. The right next step is to stop and check which secret version the service loaded for staging. A credential can be valid but still be the wrong one for that worker. Once both match, check the channel ID, the approved `chat:write` grant, and the app's channel membership separately. A passing identity check does not exercise posting or prove the event handler is reachable. [Slack auth.test response fields](https://docs.slack.dev/reference/methods/auth.test/) · [Slack's posting requirements](https://docs.slack.dev/reference/methods/chat.postMessage/)

![Troubleshooting decision tree that checks authentication, workspace and bot identity, then separates channel and scope failures from missing events.](img/slack-bot-token/triage.svg)

## Troubleshoot by where the failure occurs

| What you see                                         | First thing to check                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ---------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| No Bot User OAuth Token                              | Confirm the app has a bot user, the requested permissions are bot scopes, and installation finished in the right workspace. Check whether a request is still awaiting approval. [Slack install instructions](https://docs.slack.dev/app-management/quickstart-app-settings/)                                                                                                                                                                 |
| `not_authed` or `invalid_auth` on the identity check | For `not_authed`, confirm the service is sending a credential at all. For `invalid_auth`, check the secret version and token type. Check for expiration if your app uses rotation. [Slack auth.test errors](https://docs.slack.dev/reference/methods/auth.test/) · [Slack token rotation](https://docs.slack.dev/authentication/using-token-rotation/)                                                                                       |
| `not_allowed_token_type`                             | Read the target method's supported token types. Adding a scope won't turn an app-level token into a bot token. [Slack chat.postMessage errors](https://docs.slack.dev/reference/methods/chat.postMessage/)                                                                                                                                                                                                                                   |
| `missing_scope` after a change                       | Compare what the method needs with the scopes authorized by the affected installation. If the scope was only added to the settings, reinstall and obtain any required approval. [Slack's scope propagation details](https://docs.slack.dev/app-management/distribution/)                                                                                                                                                                     |
| `channel_not_found` or a channel permission error    | Confirm the channel ID belongs to the intended workspace, then check whether the app can access that conversation and was invited where necessary. Don't switch tokens or broaden scopes just to get past one test. [Slack's channel and permission errors](https://docs.slack.dev/reference/methods/chat.postMessage/)                                                                                                                      |
| The app can post, but doesn't respond to mentions    | Confirm the mention event is configured and the install has its scope. Then check the selected delivery mode. For HTTP, verify the configured request URL is reachable and the handler verifies Slack's signature. For Socket Mode, check that the connection is running. [Slack app setup](https://docs.slack.dev/app-management/quickstart-app-settings/) · [Slack Socket Mode](https://docs.slack.dev/apis/events-api/using-socket-mode/) |

## Checklist before you enable the bot for others

- The Slack app, approved workspace, deployment, and secret all refer to the same environment.
- Each approved bot scope has a reason tied to a feature. Staging and production grants were checked separately.
- The service loads the secret by name and leaves its value out of application logs and deployment notes.
- You know the expected workspace and bot IDs and can compare them without exposing the token.
- The bot has access to the intended test channel. If it listens for events, you have verified that path separately from outgoing messages.
- Someone owns token replacement, reinstall approvals, and the check that the bot is back in its approved channels if access is revoked.

Use a [Slack app manifest](/guides/slack-app-manifest) to track intended scopes without recording secrets. If the event arrives but no reply follows, use the [bot response diagnostic](/guides/slack-bot-not-responding). For an end-to-end app test, follow the [self-hosted bot setup](/guides/self-hosted-slack-ai-bot).

## Frequently asked questions

### Is the xoxb token the same as the xoxp or xapp token?

No. An `xoxb-` token acts as the installed bot. An `xoxp-` token acts on behalf of the consenting person and uses their granted permissions. An `xapp-` token serves app-wide operations such as connecting to Socket Mode. Don’t widen access by substituting a user token for a bot token that lacks a scope. [Slack’s bot and user token comparison](https://slack.dev/two-keys-to-one-platform-understanding-bot-and-user-tokens/) · [Slack token types](https://docs.slack.dev/authentication/tokens/)

### Can I use one Slack bot token for staging and production?

Use a separate installation and secret when staging and production are separate Slack workspaces. Reusing the production credential doesn't make it a staging token. If you're distributing an app across workspaces, build around Slack's OAuth flow and select the correct installation record at runtime. Don't configure one workspace's bot token as a fallback for another. [Slack app distribution](https://docs.slack.dev/app-management/distribution/) · [Slack OAuth installation](https://docs.slack.dev/authentication/installing-with-oauth/)

### Does the Slack bot token expire?

A non-rotating bot access token doesn’t expire on a timer, but it can be revoked. With OAuth rotation on, Slack documents a 12-hour access-token lifetime. The rotating bot access token starts with `xoxe.xoxb-`. Your app must use Slack's refresh flow and store the replacement credentials safely. Recopying the original value every time it expires is not a rotation strategy. [Slack token rotation](https://docs.slack.dev/authentication/using-token-rotation/)

### Does reinstalling give me a new token?

Treat reinstalling as a way to authorize updated permissions, not as evidence that the credential string changed. Inspect the resulting installation and check what the service actually uses. Slack says OAuth scopes are additive on repeated installs. If the goal is to remove a previously granted scope, plan to revoke the existing grant and authorize only the reduced scope set rather than assuming a smaller config removed access on its own. [Slack OAuth scope behavior](https://docs.slack.dev/authentication/installing-with-oauth/) · [Slack token revocation](https://docs.slack.dev/reference/methods/auth.revoke/)

### What if I pasted the token into chat or pushed it to Git?

Treat it as exposed even if you've already deleted the message or file. Revoke the exposed credential, reauthorize as needed, and update the service with the replacement. Revoking a standard non-rotating bot token deactivates the bot and removes its channel memberships, so recheck the channels it is approved to use after restoring service. If the app uses rotation, distinguish revoking an individual rotating token from uninstalling the app and disabling its whole installation. [Slack token revocation](https://docs.slack.dev/reference/methods/auth.revoke/) · [Slack revocation with rotation](https://docs.slack.dev/authentication/using-token-rotation/)
