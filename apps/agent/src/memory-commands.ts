import { chatCommand, commandUsage, memoryAction } from "@carl/core";
import type { InboundMessage } from "@carl/core";
import { escapeSlack } from "@carl/slack";
import { memoryTextLimit } from "./workspace-memory.js";
import type { MemoryChange, WorkspaceMemory } from "./workspace-memory.js";

export interface ChannelMemory {
  list(): Promise<ReturnType<WorkspaceMemory["list"]>>;
  change(action: MemoryChange): Promise<ReturnType<WorkspaceMemory["change"]>>;
}

const memoryHelp = `Use \`${commandUsage.remember}\`, \`${commandUsage.memory}\`, \`${commandUsage.editMemory}\`, or \`${commandUsage.deleteMemory}\`.`;
const tooLong = `Keep each fact to ${String(memoryTextLimit)} characters or fewer.`;

export async function memoryCommand(message: InboundMessage, store: ChannelMemory) {
  if (message.trigger !== "mention" && message.trigger !== "direct") return;
  const command = chatCommand(message.text);
  const remember = /^remember(?:\s+that\b)?(?:\s+([\s\S]+))?$/i.exec(command);
  const manage = /^memory(?:\s+([\s\S]+))?$/i.exec(command);
  if (!remember && !manage) return;

  const args = manage?.[1]?.trim();
  if (manage && (!args || /^list$/i.test(args))) return listMemory(store);

  const update = /^(\w+)\s+(\d+)(?:\s+([\s\S]+))?$/i.exec(args ?? "");
  const id = Number(update?.[2]);
  const verb = memoryAction.safeParse(update?.[1]?.toLowerCase()).data;
  const text = (remember?.[1] ?? update?.[3])?.trim();
  if (text && text.length > memoryTextLimit) return tooLong;

  if (remember && text)
    return changeMemory(store, { kind: "save", eventId: message.eventId, text });
  if (Number.isSafeInteger(id) && id > 0 && verb === "edit" && text)
    return changeMemory(store, { kind: "edit", id, text });
  if (Number.isSafeInteger(id) && id > 0 && verb === "delete" && !text)
    return changeMemory(store, { kind: "delete", id });
  return memoryHelp;
}

export async function listMemory(store: ChannelMemory) {
  const facts = await store.list();
  if (!facts.length) return "I haven't saved any facts in this conversation.";
  return facts.map(({ id, text }) => `*${String(id)}.* ${escapeSlack(text)}`).join("\n");
}

export async function changeMemory(store: ChannelMemory, action: MemoryChange) {
  if ("text" in action && action.text.trim().length > memoryTextLimit) return tooLong;
  const result = await store.change(action);
  switch (result.kind) {
    case "saved":
      return `Saved as fact ${String(result.id)} for this conversation.`;
    case "edited":
    case "deleted":
      return `${result.kind === "edited" ? "Updated" : "Deleted"} fact ${"id" in action ? String(action.id) : ""}.`;
    case "full":
      return "This conversation's memory is full. Use `memory` to find a fact you can delete.";
    case "unavailable":
      return "I couldn't change that fact. Check the ID with `memory`. Only the person who saved it can change it.";
  }
}

const wordPattern = /[\p{L}\p{N}]{3,}/gu;
const promptMemoryLimit = 2_400;

export function relevantFacts(facts: readonly { text: string }[], request: string) {
  const words = new Set(request.toLowerCase().match(wordPattern));
  const ranked = facts.map(({ text }) => ({
    text,
    score: (text.toLowerCase().match(wordPattern) ?? []).filter((word) => words.has(word)).length,
  }));
  ranked.sort((a, b) => b.score - a.score);
  let remaining = promptMemoryLimit;
  return ranked.flatMap(({ text }) => {
    if (text.length > remaining) return [];
    remaining -= text.length;
    return [text];
  });
}
