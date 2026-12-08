import type { InboundMessage } from "@carl/core";
import type { z } from "zod";
import type { knowledgeCommandInput } from "./knowledge-runtime.js";
import type { WorkspaceAgent } from "./workspace-agent.js";

type Execute = (
  action: z.input<typeof knowledgeCommandInput>,
) => ReturnType<WorkspaceAgent["knowledgeCommand"]>;

export async function knowledgeCommand(message: InboundMessage, execute: Execute) {
  if (message.trigger !== "mention" && message.trigger !== "direct") return;
  const text = message.text.trim().replace(/^<@[A-Z0-9_]+>\s*/i, "");
  const mode = /^ideas\s+(off|on)$/i.exec(text);
  if (mode) {
    const muted = mode[1]?.toLowerCase() === "off";
    await execute({ kind: "mute", muted });
    return muted
      ? "Ideas are off here. Use `ideas on` to turn them back on."
      : "Ideas are on here.";
  }

  if (/^knowledge$/i.test(text)) {
    const result = await execute({ kind: "list" });
    if (result.kind !== "list" || !result.facts.length)
      return "I don't have any learned facts to show for this conversation.";
    return result.facts
      .map(({ id, text, permalink }) => {
        const escaped = text
          .replaceAll("&", "&amp;")
          .replaceAll("<", "&lt;")
          .replaceAll(">", "&gt;");
        return `*${String(id)}.* ${escaped} <${permalink}|Slack context>`;
      })
      .join("\n");
  }

  const forget = /^forget(?:\s+(\d+))?$/i.exec(text);
  if (!forget) return;
  const id = Number(forget[1]);
  if (!Number.isSafeInteger(id) || id < 1)
    return "Use `forget <ID>`. Use `knowledge` in a public channel to find the ID.";
  const result = await execute({ kind: "forget", id });
  return result.kind === "forget" && result.forgotten
    ? `I forgot fact ${String(id)}.`
    : "I couldn't find that fact. Use `knowledge` in its channel to check the ID.";
}
