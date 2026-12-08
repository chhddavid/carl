import { withAbort } from "@carl/core";
import type { CommandResult } from "@carl/core";

async function capture(stream: ReadableStream | null, maxBytes: number, signal: AbortSignal) {
  const tail = new Uint8Array(maxBytes);
  let end = 0;
  let total = 0;
  if (!stream) return { tail: new Uint8Array(), total };
  const reader = stream.getReader();
  const cancel = () => {
    // Cancellation unblocks read() immediately. The underlying source may never acknowledge it.
    void reader.cancel().catch(() => undefined);
  };
  signal.addEventListener("abort", cancel, { once: true });
  try {
    if (signal.aborted) cancel();
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) break;
      if (!(chunk.value instanceof Uint8Array)) throw new Error("Invalid container output");
      total += chunk.value.byteLength;
      const bytes = chunk.value.subarray(-maxBytes);
      const first = Math.min(maxBytes - end, bytes.byteLength);
      tail.set(bytes.subarray(0, first), end);
      tail.set(bytes.subarray(first), 0);
      end = (end + bytes.byteLength) % maxBytes;
    }
  } finally {
    signal.removeEventListener("abort", cancel);
    reader.releaseLock();
  }
  if (total < maxBytes) return { tail: tail.subarray(0, total), total };
  const ordered = new Uint8Array(maxBytes);
  ordered.set(tail.subarray(end));
  ordered.set(tail.subarray(0, end), maxBytes - end);
  return { tail: ordered, total };
}

export async function readProcess(
  process: Pick<ExecProcess, "exitCode" | "stdout" | "stderr">,
  maxBytes: number,
  signal: AbortSignal,
  pipeGraceMs = 2_000,
): Promise<CommandResult> {
  const pipes = new AbortController();
  const pipeSignal = AbortSignal.any([signal, pipes.signal]);
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const exit = withAbort(signal, async () => {
      const exitCode = await process.exitCode;
      if (!pipeSignal.aborted) {
        timer = setTimeout(() => {
          pipes.abort();
        }, pipeGraceMs);
      }
      return exitCode;
    });
    const [exitCode, stdout, stderr] = await Promise.all([
      exit,
      capture(process.stdout, maxBytes, pipeSignal),
      capture(process.stderr, maxBytes, pipeSignal),
    ]);
    return commandResult(exitCode, stdout, stderr, maxBytes, pipeSignal.aborted);
  } finally {
    clearTimeout(timer);
    pipes.abort();
  }
}

type Captured = Awaited<ReturnType<typeof capture>>;

function commandResult(
  exitCode: number,
  stdout: Captured,
  stderr: Captured,
  maxBytes: number,
  cancelled: boolean,
): CommandResult {
  const stderrLimit = Math.min(
    stderr.tail.length,
    Math.max(Math.floor(maxBytes / 2), maxBytes - stdout.tail.length),
  );
  const stdoutLimit = Math.min(stdout.tail.length, maxBytes - stderrLimit);
  const decoder = new TextDecoder();
  return {
    exitCode,
    stdout: decoder.decode(stdout.tail.subarray(stdout.tail.length - stdoutLimit)),
    stderr: decoder.decode(stderr.tail.subarray(stderr.tail.length - stderrLimit)),
    truncated: cancelled || stdout.total > stdoutLimit || stderr.total > stderrLimit,
  };
}
