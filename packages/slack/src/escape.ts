/** Escapes text from members or models before it goes into Slack mrkdwn. */
export function escapeSlack(text: string) {
  return text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}
