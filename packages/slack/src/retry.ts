import { z } from "zod";

const retryNumber = z.string().regex(/^\d+$/).transform(Number).pipe(z.int().nonnegative());

export function readSlackRetry(headers: Headers) {
  const number = retryNumber.safeParse(headers.get("x-slack-retry-num"));
  return { number: number.data ?? 0, reason: headers.get("x-slack-retry-reason") };
}
