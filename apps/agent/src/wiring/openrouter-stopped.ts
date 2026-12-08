import type { ReportedStoppedUsage, StoppedUsageResolver } from "@carl/core";
import { z } from "zod";

// source: https://openrouter.ai/docs/api-reference/get-a-generation
export const generationId = z
  .string()
  .max(128)
  .regex(/^gen-[0-9A-Za-z-]+$/);
const tokenCount = z.int().nonnegative().nullish();
const generation = z.object({
  data: z.object({
    id: generationId,
    cancelled: z.boolean(),
    tokens_prompt: tokenCount,
    tokens_completion: tokenCount,
    native_tokens_prompt: tokenCount,
    native_tokens_completion: tokenCount,
    native_tokens_cached: tokenCount,
    total_cost: z.number().nonnegative(),
  }),
});
const streamChunk = z.object({ id: generationId });

export async function lookupGeneration(
  fetcher: typeof fetch,
  apiKey: string,
  id: string,
): Promise<(ReportedStoppedUsage & { providerCostUsd: number }) | undefined> {
  const url = new URL("https://openrouter.ai/api/v1/generation");
  url.searchParams.set("id", id);
  try {
    const response = await fetcher(url.href, {
      headers: { authorization: `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(3_000),
    });
    if (!response.ok) return;
    const data = generation.safeParse(await response.json()).data?.data;
    if (data?.id !== id) return;
    const inputTokens = data.native_tokens_prompt ?? data.tokens_prompt;
    const outputTokens = data.native_tokens_completion ?? data.tokens_completion;
    const cacheReadTokens = data.native_tokens_cached ?? 0;
    if (inputTokens == null || outputTokens == null || cacheReadTokens > inputTokens) return;
    return {
      usage: {
        inputTokens,
        inputTokenDetails: {
          noCacheTokens: inputTokens - cacheReadTokens,
          cacheReadTokens,
          // The generation API has no cache-write count (docs read 2026-12-07), only
          // native_tokens_cached and cache_discount in USD, so writes are priced as input.
          cacheWriteTokens: undefined,
        },
        outputTokens,
        outputTokenDetails: { textTokens: undefined, reasoningTokens: undefined },
        totalTokens: inputTokens + outputTokens,
      },
      providerCostUsd: data.total_cost,
    };
  } catch {
    // The caller keeps the hold for another attempt on transport or JSON failures.
    return;
  }
}

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export function openRouterStoppedUsage(
  fetcher: typeof fetch,
  apiKey: string,
  sleep = wait,
): { fetch: typeof fetch; stoppedUsage: StoppedUsageResolver } {
  let id: string | undefined;
  return {
    fetch: async (input, init) => {
      const response = await fetcher(input, init);
      // source: https://openrouter.ai/docs/api-reference/streaming
      // Headers arrive before content, including for streams stopped before the first chunk.
      id = generationId.safeParse(response.headers.get("x-generation-id")).data;
      return response;
    },
    stoppedUsage: {
      observe(raw) {
        id ??= streamChunk.safeParse(raw).data?.id;
      },
      async resolve() {
        if (!id) return;
        const reference = id;
        for (const delay of [0, 1_000, 2_000, 4_000, 8_000]) {
          if (delay > 0) await sleep(delay);
          const result = await lookupGeneration(fetcher, apiKey, reference);
          if (result) return result;
        }
        return { reference };
      },
    },
  };
}
