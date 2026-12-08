import { describe, expect, it } from "vitest";
import { taskId } from "../ids.js";
import {
  MemoryResultStore,
  readPage,
  resultChunk,
  resultHandle,
  resultPreview,
  storedBody,
  taskResultLimit,
} from "./task-results.js";

const encoder = new TextEncoder();
const bytes = (text: string) => encoder.encode(text).byteLength;
const quoted = (text: string) => bytes(JSON.stringify(text));
const rows = Array.from({ length: 80 }, (_, i) => ({
  id: `ENG-${String(1000 + i)}`,
  title: `Issue ${String(i)}`,
  body: "x".repeat(500),
}));

describe("resultPreview", () => {
  it("shows a JSON object's fields with long values cut and the first rows of its first list", () => {
    const text = JSON.stringify({
      cursor: "c".repeat(1_000),
      count: 80,
      nested: { deep: "d".repeat(400) },
      issues: rows,
      later: [1, 2, 3],
    });
    const preview = resultPreview(text);
    expect(quoted(preview.text)).toBeLessThanOrEqual(resultChunk);
    expect(quoted(preview.text)).toBeGreaterThan(resultChunk - 600);
    const shown = JSON.parse(preview.text) as {
      cursor: string;
      count: number;
      nested: string;
      issues: { id: string; body: string }[];
      later: number[];
    };
    expect(shown.cursor).toBe(`${"c".repeat(200)}…`);
    expect(shown.count).toBe(80);
    expect(shown.nested).toMatch(/^\[object, \d+ bytes\]$/);
    expect(shown.later).toEqual([1, 2, 3]);
    expect(shown.issues[0]?.id).toBe("ENG-1000");
    expect(shown.issues[0]?.body).toBe(`${"x".repeat(200)}…`);
    expect(preview.rows).toEqual({ shown: shown.issues.length, total: 80 });
  });

  it("shows the first rows of a JSON array", () => {
    const preview = resultPreview(JSON.stringify(rows));
    const shown = JSON.parse(preview.text) as unknown[];
    expect(shown.length).toBeGreaterThan(3);
    expect(preview.rows).toEqual({ shown: shown.length, total: 80 });
    expect(quoted(preview.text)).toBeLessThanOrEqual(resultChunk);
  });

  it("shows the start of plain text, cut at a line end", () => {
    const text = Array.from({ length: 400 }, (_, i) => `line ${String(i)} of the report`).join(
      "\n",
    );
    const preview = resultPreview(text);
    expect(preview.rows).toBeUndefined();
    expect(text.startsWith(preview.text.slice(0, -2))).toBe(true);
    expect(preview.text.endsWith("report\n…")).toBe(true);
    expect(quoted(preview.text)).toBeLessThanOrEqual(resultChunk);
  });

  it("never splits a multibyte character and counts escapes in the budget", () => {
    const emoji = resultPreview("😀".repeat(5_000));
    expect(emoji.text).not.toContain("�");
    expect(emoji.text.endsWith("😀…")).toBe(true);
    expect(quoted(emoji.text)).toBeLessThanOrEqual(resultChunk);
    const escaped = resultPreview('"'.repeat(10_000));
    expect(quoted(escaped.text)).toBeLessThanOrEqual(resultChunk);
    expect(quoted(escaped.text)).toBeGreaterThan(resultChunk - 10);
  });
});

describe("readPage", () => {
  const body = storedBody(JSON.stringify({ total: 80, issues: rows }));

  it("stores one row per line", () => {
    const lines = body.split("\n");
    expect(lines[0]).toBe("{");
    expect(lines[1]).toBe('"total": 80,');
    expect(lines[2]).toBe('"issues": [');
    expect(JSON.parse(lines[3]?.replace(/,$/, "") ?? "")).toEqual(rows[0]);
    expect(JSON.parse(body)).toEqual({ total: 80, issues: rows });
  });

  it("pages through the whole result at line ends", () => {
    let offset: number | undefined = 0;
    const parts: string[] = [];
    while (offset !== undefined) {
      const page = readPage(body, { offset });
      expect(bytes(page.text)).toBeLessThanOrEqual(resultChunk);
      expect(page.total).toBe(bytes(body));
      if (page.nextOffset !== undefined) expect(page.text.endsWith("\n")).toBe(true);
      parts.push(page.text);
      offset = page.nextOffset;
    }
    expect(parts.length).toBeGreaterThan(10);
    expect(parts.join("")).toBe(body);
  });

  it("cuts pages on UTF-8 boundaries, including from an offset inside a character", () => {
    const text = "é😀".repeat(3_000);
    const first = readPage(text, {});
    expect(first.text).not.toContain("�");
    expect(first.nextOffset).toBe(bytes(first.text));
    const inside = readPage(text, { offset: 1 });
    expect(inside.text.startsWith("😀")).toBe(true);
    expect(readPage(text, { offset: 10 ** 9 })).toEqual({ text: "", total: bytes(text) });
  });

  it("returns numbered lines that contain any of the query's words", () => {
    const page = readPage(body, { query: "eng-1007  ENG-1042" });
    const lines = page.text.split("\n");
    expect(lines).toHaveLength(2);
    expect(lines[0]).toMatch(/^11: \{"id":"ENG-1007"/);
    expect(lines[1]).toMatch(/^46: \{"id":"ENG-1042"/);
    expect(page.nextOffset).toBeUndefined();
    expect(readPage(body, { query: "absent" }).text).toBe("No lines matched.");
  });

  it("caps a query's lines and cuts a long line around the match", () => {
    const many = readPage(body, { query: "eng" });
    expect(bytes(many.text)).toBeLessThanOrEqual(resultChunk + 100);
    expect(many.text).toMatch(/… \d+ more matching lines not shown\.$/);
    const long = readPage(`${"a".repeat(5_000)} needle ${"b".repeat(5_000)}`, { query: "needle" });
    expect(long.text).toMatch(/^1: …a+ needle b+…$/);
    expect(bytes(long.text)).toBeLessThan(400);
  });
});

describe("MemoryResultStore", () => {
  const task = taskId.parse("task-a");

  it("keeps handles to their task and refuses past the task limit", async () => {
    const store = new MemoryResultStore();
    const handle = await store.put(task, "result");
    expect(handle).toMatch(/^r_[a-z2-7]{10}$/);
    if (!handle) throw new Error("Expected a handle");
    expect(await store.read(taskId.parse("task-b"), handle, {})).toBeUndefined();
    expect(await store.read(task, "r_aaaaaaaaaa", {})).toBeUndefined();
    expect((await store.read(task, handle, {}))?.text).toBe("result");
    expect(await store.put(task, "x".repeat(taskResultLimit))).toBeUndefined();
    await store.clear(task);
    expect(store.size).toBe(0);
  });

  it("makes distinct handles", () => {
    const handles = new Set(Array.from({ length: 1_000 }, resultHandle));
    expect(handles.size).toBe(1_000);
  });
});
