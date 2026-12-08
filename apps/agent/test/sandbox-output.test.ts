import { expect, it, vi } from "vitest";
import { readProcess } from "../src/sandbox-output.js";

it("returns captured output when a pipe stays open after process exit", async () => {
  const cancel = vi.fn(() => new Promise<void>(() => undefined));
  const stdout = new ReadableStream({
    start(controller) {
      controller.enqueue(new TextEncoder().encode("command output"));
    },
    cancel,
  });
  const result = await readProcess(
    { exitCode: Promise.resolve(0), stdout, stderr: null },
    128,
    new AbortController().signal,
    10,
  );
  expect(result).toEqual({ exitCode: 0, stdout: "command output", stderr: "", truncated: true });
  expect(cancel).toHaveBeenCalledOnce();
  expect(stdout.locked).toBe(false);
});

it("cancels readers when a command aborts before its process exits", async () => {
  const cancel = vi.fn();
  const stdout = new ReadableStream({ cancel });
  const abort = new AbortController();
  const pending = readProcess(
    { exitCode: new Promise(() => undefined), stdout, stderr: null },
    128,
    abort.signal,
  );
  abort.abort(new Error("Command aborted"));
  await expect(pending).rejects.toThrow("Command aborted");
  expect(cancel).toHaveBeenCalledOnce();
  expect(stdout.locked).toBe(false);
});
