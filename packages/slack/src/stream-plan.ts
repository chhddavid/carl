const maxMarkdown = 12_000;
const maxStreamMs = 10 * 60 * 1_000;

export function takeMarkdown(markdown: string, written = 0) {
  let end = Math.min(maxMarkdown - written, markdown.length);
  // Keep a surrogate pair together when the cut lands on its leading unit.
  const lastUnit = markdown.charCodeAt(end - 1);
  if (end < markdown.length && lastUnit >= 0xd800 && lastUnit <= 0xdbff) end--;
  return { part: markdown.slice(0, end), rest: markdown.slice(end) };
}

export function planStreamWrite(startedAt: number, now: number, written: number, markdown: string) {
  const expired = now - startedAt >= maxStreamMs;
  const { part, rest } = expired ? { part: "", rest: markdown } : takeMarkdown(markdown, written);
  return { part, rest, expired };
}
