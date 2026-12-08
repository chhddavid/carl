import type { Proposal } from "./code-tools.js";

function oneLine(text: string) {
  return text.trim().replace(/\r\n?|\n/g, " ");
}

function slackText(text: string) {
  return oneLine(text).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

function markdownCodeSpan(text: string) {
  const ticks = text.match(/`+/g) ?? [];
  const fence = "`".repeat(1 + Math.max(0, ...ticks.map((tick) => tick.length)));
  const inner = text.startsWith("`") || text.endsWith("`") ? ` ${text} ` : text;
  return `${fence}${inner}${fence}`;
}

export function pullRequestBody(proposal: Proposal, exitCode: number, issue?: number) {
  const command = markdownCodeSpan(oneLine(proposal.testCommand));
  const result = exitCode === 0 ? "passed" : "failed";
  return [
    proposal.body.trim(),
    issue === undefined ? "" : `Fixes #${String(issue)}`,
    `Tests: ${command} ${result} (exit ${String(exitCode)})`,
  ]
    .filter(Boolean)
    .join("\n\n");
}

export function pullRequestMessage(
  { url, number }: { url: string; number: number },
  proposal: Proposal,
  exitCode: number,
) {
  const summary = slackText(proposal.summary ?? proposal.title);
  const sentence = /[.!?]$/.test(summary) ? summary : `${summary}.`;
  const command = slackText(proposal.testCommand).replaceAll("`", "′");
  const result = exitCode === 0 ? "passed" : `failed (exit ${String(exitCode)})`;
  return `Opened <${url}|PR #${String(number)}>: ${sentence}\nTests: \`${command}\` ${result}.`;
}
