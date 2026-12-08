export async function withAbort<T>(signal: AbortSignal, run: () => Promise<T>): Promise<T> {
  signal.throwIfAborted();
  let rejectOnAbort: (() => void) | undefined;
  try {
    const aborted = new Promise<never>((_resolve, reject) => {
      rejectOnAbort = () => {
        const reason: unknown = signal.reason;
        reject(reason instanceof Error ? reason : new Error("Operation cancelled."));
      };
      signal.addEventListener("abort", rejectOnAbort, { once: true });
    });
    return await Promise.race([aborted, run()]);
  } finally {
    if (rejectOnAbort) signal.removeEventListener("abort", rejectOnAbort);
  }
}
