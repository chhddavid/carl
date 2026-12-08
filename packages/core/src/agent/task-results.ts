import { z } from "zod";
import type { TaskId } from "../ids.js";
import { truncateUtf8 } from "../mcp/contracts.js";

/** A result above this many UTF-8 bytes is stored, and the model sees a preview and a handle. */
export const inlineResultLimit = 4 * 1024;
/** About 1,000 tokens: the most a preview, a page or a query's lines may take. */
export const resultChunk = 3_500;
/** The most one task may store; later results are not kept. */
export const taskResultLimit = 2 * 1024 * 1024;

export interface ResultReadOptions {
  readonly offset?: number;
  readonly query?: string;
}

export interface ResultPage {
  readonly text: string;
  readonly total: number;
  readonly nextOffset?: number;
}

/**
 * A running task's stored tool results (task working memory, ADR 0009). A handle is valid only
 * for the task that stored it.
 */
export interface ResultStore {
  /** Returns the handle, or nothing when the task has reached its storage limit. */
  put(taskId: TaskId, body: string): Promise<string | undefined>;
  read(taskId: TaskId, handle: string, options: ResultReadOptions): Promise<ResultPage | undefined>;
  clear(taskId: TaskId): Promise<void>;
}

const encoder = new TextEncoder();
const decoder = new TextDecoder();
const bytesOf = (text: string) => encoder.encode(text).byteLength;
const alphabet = "abcdefghijklmnopqrstuvwxyz234567";

/** `r_` and 10 random base32 characters (50 bits). */
export function resultHandle() {
  const random = crypto.getRandomValues(new Uint8Array(10));
  return `r_${Array.from(random, (byte) => alphabet[byte & 31] ?? "a").join("")}`;
}

const json = z.json();
type Json = z.output<typeof json>;
type JsonObject = Record<string, Json>;
const isObject = (value: Json): value is JsonObject =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function parseStructured(text: string) {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return undefined;
  }
  const parsed = json.safeParse(value);
  return parsed.success && typeof parsed.data === "object" && parsed.data !== null
    ? parsed.data
    : undefined;
}

/** One line per row of an array, and per top-level field, so pages and queries keep rows whole. */
function lines(value: Json): string {
  if (Array.isArray(value))
    return value.length ? `[\n${value.map((row) => JSON.stringify(row)).join(",\n")}\n]` : "[]";
  if (!isObject(value)) return JSON.stringify(value);
  const fields = Object.entries(value).map(
    ([key, field]) =>
      `${JSON.stringify(key)}: ${Array.isArray(field) ? lines(field) : JSON.stringify(field)}`,
  );
  return fields.length ? `{\n${fields.join(",\n")}\n}` : "{}";
}

/** The text Carl stores for a result: structured JSON gets a row per line, other text is kept. */
export function storedBody(text: string) {
  const value = parseStructured(text);
  return value === undefined ? text : lines(value);
}

const valueLimit = 200;

function shorten(value: Json): Json {
  if (typeof value === "string")
    return value.length > valueLimit ? `${value.slice(0, valueLimit)}…` : value;
  if (value === null || typeof value !== "object") return value;
  const size = bytesOf(JSON.stringify(value));
  if (size <= valueLimit) return value;
  return Array.isArray(value)
    ? `[${String(value.length)} items, ${String(size)} bytes]`
    : `[object, ${String(size)} bytes]`;
}

const shortRow = (row: Json): Json =>
  isObject(row)
    ? Object.fromEntries(Object.entries(row).map(([key, field]) => [key, shorten(field)]))
    : shorten(row);

/** The first rows for which the candidate still fits. */
function firstRows(rows: readonly Json[], fits: (rows: Json[]) => boolean) {
  const shown: Json[] = [];
  for (const row of rows) {
    const short = shortRow(row);
    if (!fits([...shown, short])) break;
    shown.push(short);
  }
  return shown;
}

/** The longest start of the text whose quoted form fits, cut at a line end when one is near. */
function textStart(text: string, maximum: number) {
  let limit = maximum;
  for (;;) {
    if (limit <= 3) return "…";
    let cut = truncateUtf8(text, limit);
    if (cut !== text) {
      const newline = cut.lastIndexOf("\n");
      if (newline > cut.length / 2) cut = `${cut.slice(0, newline)}\n…`;
    }
    const over = bytesOf(JSON.stringify(cut)) - maximum;
    if (over <= 0) return cut;
    // Escaped characters take up to six bytes, so shrink gradually.
    limit -= Math.ceil(over / 2);
  }
}

export interface ResultPreview {
  /** The preview, which the caller labels untrusted and quotes as a JSON string. */
  readonly text: string;
  readonly rows?: { readonly shown: number; readonly total: number };
}

/**
 * About 1,000 tokens of a result: for JSON, top-level fields with long values cut and the first
 * rows of the top-level array or of the object's first array field; otherwise the start of the
 * text. `maximum` bounds the preview's bytes once quoted as a JSON string.
 */
export function resultPreview(text: string, maximum = resultChunk): ResultPreview {
  const value = parseStructured(text);
  const fits = (candidate: Json) => bytesOf(JSON.stringify(JSON.stringify(candidate))) <= maximum;
  if (Array.isArray(value)) {
    const shown = firstRows(value, fits);
    if (shown.length)
      return {
        text: JSON.stringify(shown),
        rows: { shown: shown.length, total: value.length },
      };
  } else if (value !== undefined) {
    const entries = Object.entries(value);
    const list = entries.find(([, field]) => Array.isArray(field));
    const base: JsonObject = Object.fromEntries(
      entries.map(([key, field]) => [key, list?.[0] === key ? [] : shorten(field)]),
    );
    if (fits(base)) {
      if (!list || !Array.isArray(list[1])) return { text: JSON.stringify(base) };
      const [key, rows] = list;
      const shown = firstRows(rows, (candidate) => fits({ ...base, [key]: candidate }));
      return {
        text: JSON.stringify({ ...base, [key]: shown }),
        rows: { shown: shown.length, total: rows.length },
      };
    }
  }
  return { text: textStart(text, maximum) };
}

/** Moves forward past UTF-8 continuation bytes to the start of a code point. */
function forward(bytes: Uint8Array, index: number) {
  let at = index;
  while (at < bytes.length && ((bytes[at] ?? 0) & 0xc0) === 0x80) at++;
  return at;
}

/** Moves back to the start of a code point. */
function back(bytes: Uint8Array, index: number) {
  let at = Math.min(index, bytes.length);
  while (at > 0 && at < bytes.length && ((bytes[at] ?? 0) & 0xc0) === 0x80) at--;
  return at;
}

const excerptChars = 360;

/** A long line cut to the part around the match. */
function excerpt(line: string, at: number) {
  if (bytesOf(line) <= excerptChars) return line;
  const start = Math.max(0, at - excerptChars / 3);
  const part = line.slice(start, start + excerptChars);
  return `${start > 0 ? "…" : ""}${part}${start + excerptChars < line.length ? "…" : ""}`;
}

function matchingLines(body: string, query: string) {
  const words = [...new Set(query.toLowerCase().split(/\s+/u).filter(Boolean))].slice(0, 20);
  const shown: string[] = [];
  let bytes = 0;
  let matched = 0;
  for (const [index, line] of body.split("\n").entries()) {
    const lower = line.toLowerCase();
    const hits = words.map((word) => lower.indexOf(word)).filter((at) => at >= 0);
    if (!hits.length) continue;
    matched++;
    const text = `${String(index + 1)}: ${excerpt(line, Math.min(...hits))}`;
    const size = bytesOf(text) + 1;
    if (bytes + size > resultChunk) continue;
    bytes += size;
    shown.push(text);
  }
  if (!matched) return "No lines matched.";
  const more = matched - shown.length;
  return shown.join("\n") + (more ? `\n… ${String(more)} more matching lines not shown.` : "");
}

/**
 * A page of a stored result: without `query`, about 3,500 bytes from the byte `offset`, ending
 * at a line end when one is near; with `query`, numbered lines containing any of its words.
 */
export function readPage(body: string, { offset = 0, query }: ResultReadOptions): ResultPage {
  const bytes = encoder.encode(body);
  const total = bytes.byteLength;
  if (query) return { text: matchingLines(body, query), total };
  const start = forward(bytes, Math.min(offset, total));
  let end = back(bytes, start + resultChunk);
  if (end < total) {
    const newline = bytes.lastIndexOf(10, end - 1);
    if (newline >= start + resultChunk / 2) end = newline + 1;
  }
  if (end <= start && start < total) end = forward(bytes, start + 1);
  return {
    text: decoder.decode(bytes.subarray(start, end)),
    total,
    ...(end < total ? { nextOffset: end } : {}),
  };
}

/** An in-memory store, for tests and runs without durable storage. */
export class MemoryResultStore implements ResultStore {
  private readonly tasks = new Map<string, Map<string, string>>();

  put(taskId: TaskId, body: string) {
    const results = this.tasks.get(taskId) ?? new Map<string, string>();
    const used = [...results.values()].reduce((sum, stored) => sum + bytesOf(stored), 0);
    if (used + bytesOf(body) > taskResultLimit) return Promise.resolve(undefined);
    const handle = resultHandle();
    results.set(handle, body);
    this.tasks.set(taskId, results);
    return Promise.resolve(handle);
  }

  read(taskId: TaskId, handle: string, options: ResultReadOptions) {
    const body = this.tasks.get(taskId)?.get(handle);
    return Promise.resolve(body === undefined ? undefined : readPage(body, options));
  }

  clear(taskId: TaskId) {
    this.tasks.delete(taskId);
    return Promise.resolve();
  }

  /** Stored results across tasks, for tests. */
  get size() {
    return [...this.tasks.values()].reduce((sum, results) => sum + results.size, 0);
  }
}
