import type { StoppedUsageResolver } from "@carl/core";
import { z } from "zod";

// source: https://platform.claude.com/docs/en/build-with-claude/streaming
const tokenCount = z.int().nonnegative();
const streamEvidence = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("message_start"),
    message: z.object({
      usage: z.object({
        input_tokens: tokenCount,
        cache_creation_input_tokens: tokenCount.nullish(),
        cache_read_input_tokens: tokenCount.nullish(),
        output_tokens: tokenCount.optional(),
      }),
    }),
  }),
  z.object({
    type: z.literal("message_delta"),
    usage: z.object({ output_tokens: tokenCount }),
  }),
  z.object({
    type: z.literal("content_block_start"),
    content_block: z.object({ type: z.literal("text"), text: z.string() }),
  }),
  z.object({
    type: z.literal("content_block_delta"),
    delta: z.object({ type: z.literal("text_delta"), text: z.string() }),
  }),
]);

// source: https://platform.claude.com/docs/en/build-with-claude/token-counting
const countResponse = z.object({ input_tokens: tokenCount });
interface CountMessage {
  readonly role: "user" | "assistant";
  readonly content: string;
}

export function anthropicStoppedUsage(
  fetcher: typeof fetch,
  apiKey: string,
  model: string,
  baseURL = "https://api.anthropic.com/v1",
): StoppedUsageResolver {
  let noCacheTokens: number | undefined;
  let cacheWriteTokens = 0;
  let cacheReadTokens = 0;
  let reportedOutput = 0;
  let text = "";

  async function count(messages: CountMessage[], signal: AbortSignal) {
    const response = await fetcher(`${baseURL}/messages/count_tokens`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({ model, messages }),
      signal,
    });
    if (!response.ok) return;
    return countResponse.safeParse(await response.json()).data?.input_tokens;
  }

  return {
    observe(raw) {
      const event = streamEvidence.safeParse(raw).data;
      if (!event) return;
      switch (event.type) {
        case "message_start": {
          const { usage } = event.message;
          noCacheTokens = usage.input_tokens;
          cacheWriteTokens = usage.cache_creation_input_tokens ?? 0;
          cacheReadTokens = usage.cache_read_input_tokens ?? 0;
          reportedOutput = usage.output_tokens ?? 0;
          break;
        }
        case "message_delta":
          reportedOutput = event.usage.output_tokens;
          break;
        case "content_block_start":
          text += event.content_block.text;
          break;
        case "content_block_delta":
          text += event.delta.text;
          break;
      }
    },
    async resolve() {
      if (noCacheTokens === undefined) return;
      let counted = 0;
      if (text.length > 0) {
        // Keep the assistant turn inside the conversation so it isn't treated as prefill.
        // source: https://platform.claude.com/docs/en/api/messages/count_tokens
        const userTurn: CountMessage = { role: "user", content: "." };
        const signal = AbortSignal.timeout(3_000);
        try {
          const [baseline, withText] = await Promise.all([
            count([userTurn, userTurn], signal),
            count([userTurn, { role: "assistant", content: text }, userTurn], signal),
          ]);
          if (baseline === undefined || withText === undefined || withText < baseline) return;
          counted = withText - baseline;
        } catch {
          return;
        }
      }
      const outputTokens = Math.max(reportedOutput, counted);
      const inputTokens = noCacheTokens + cacheWriteTokens + cacheReadTokens;
      return {
        usage: {
          inputTokens,
          inputTokenDetails: { noCacheTokens, cacheWriteTokens, cacheReadTokens },
          outputTokens,
          outputTokenDetails: { textTokens: undefined, reasoningTokens: undefined },
          totalTokens: inputTokens + outputTokens,
        },
      };
    },
  };
}
