import { escapeSlack } from "@carl/slack";

export function shortSlackPrompt(prompt: string) {
  const text = prompt.replace(/\s+/g, " ");
  return escapeSlack(text.length > 120 ? `${text.slice(0, 119)}…` : text);
}
