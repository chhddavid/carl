import type { HomeTabView, ModalView, SlackAPIClient } from "slack-web-api-client";
import { slackCall } from "./client.js";

export async function publishView(client: SlackAPIClient, userId: string, view: HomeTabView) {
  await slackCall("views.publish", () => client.views.publish({ user_id: userId, view }));
}

/** Slack accepts a trigger for three seconds after the interaction. */
export async function openView(client: SlackAPIClient, triggerId: string, view: ModalView) {
  await slackCall("views.open", () => client.views.open({ trigger_id: triggerId, view }));
}
