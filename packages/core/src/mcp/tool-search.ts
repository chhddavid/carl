import { z } from "zod";
import { truncateUtf8 } from "./contracts.js";

const word = /[\p{L}\p{N}]+/gu;
const property = z.object({
  type: z.union([z.string(), z.string().array()]).optional(),
  description: z.string().optional(),
});
const objectSchema = z.object({
  properties: z.record(z.string(), z.unknown()).optional(),
  required: z.string().array().optional(),
});

/**
 * Lowercase words of letters and digits, with camelCase split, so `listIssues`, `list_issues`
 * and `list-issues` all give `list issues`. Each word is at most 64 characters.
 */
export function searchWords(text: string, limit = Infinity): string[] {
  const spaced = text
    .replace(/([\p{Ll}\p{N}])(\p{Lu})/gu, "$1 $2")
    .replace(/(\p{Lu})(\p{Lu}\p{Ll})/gu, "$1 $2");
  const words = new Set<string>();
  for (const [match] of spaced.matchAll(word)) {
    if (words.size >= limit) break;
    words.add(match.toLowerCase().slice(0, 64));
  }
  return [...words];
}

function oneLine(text: string, maximum: number) {
  const line = text.replace(/\s+/gu, " ").trim();
  return line.length > maximum ? `${line.slice(0, maximum - 1)}…` : line;
}

/** Top-level properties of a stored JSON Schema; nothing for a schema Carl can't read. */
function properties(schema: string) {
  let parsed;
  try {
    parsed = objectSchema.safeParse(JSON.parse(schema));
  } catch {
    return [];
  }
  if (!parsed.success) return [];
  const required = new Set(parsed.data.required);
  return Object.entries(parsed.data.properties ?? {}).map(([name, value]) => {
    const { type, description } = property.safeParse(value).data ?? {};
    return {
      name,
      type: (Array.isArray(type) ? type.join("|") : type) ?? "any",
      description: description ?? "",
      required: required.has(name),
    };
  });
}

/** The words a tool is found by: its name, its description and its parameters. */
export function toolSearchText(tool: {
  readonly name: string;
  readonly description: string;
  readonly input_schema: string;
}) {
  return {
    name: searchWords(tool.name).join(" "),
    description: tool.description,
    params: properties(tool.input_schema)
      .map(({ name, description }) =>
        [...searchWords(name), truncateUtf8(description, 200)].join(" "),
      )
      .join(" "),
  };
}

const encoder = new TextEncoder();
const inputLimit = 600;

/** A one-line description of at most 200 characters. */
export function searchDescription(description: string) {
  return oneLine(description, 200);
}

/** Top-level parameters with their types, such as `query: string (required); limit: integer`. */
export function compactInput(schema: string) {
  const parts: string[] = [];
  let bytes = 0;
  for (const { name, type, required } of properties(schema)) {
    const part = `${oneLine(name, 64)}: ${oneLine(type, 32)}${required ? " (required)" : ""}`;
    const size = encoder.encode(part).byteLength + 2;
    if (bytes + size > inputLimit - 3) return `${parts.join("; ")}; …`;
    bytes += size;
    parts.push(part);
  }
  return parts.length ? parts.join("; ") : "no arguments";
}
