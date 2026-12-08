import type { LanguageModelMiddleware } from "ai";

interface InputTokens {
  readonly total: number | undefined;
  readonly noCache: number | undefined;
  readonly cacheRead: number | undefined;
  readonly cacheWrite: number | undefined;
}

/**
 * @openrouter/ai-sdk-provider 3.1.0 reports cache writes but sets noCache to total minus
 * reads, so writes are counted twice. Subtract them when that is the provider's arithmetic.
 */
export function correctUsage<Usage extends { readonly inputTokens: InputTokens }>(
  usage: Usage,
): Usage {
  const { total, noCache, cacheRead = 0, cacheWrite } = usage.inputTokens;
  if (total === undefined || noCache === undefined || !cacheWrite) return usage;
  const corrected = total - cacheRead - cacheWrite;
  if (corrected < 0 || noCache !== total - cacheRead) return usage;
  return { ...usage, inputTokens: { ...usage.inputTokens, noCache: corrected } };
}

export const openRouterUsageMiddleware: LanguageModelMiddleware = {
  wrapGenerate: async ({ doGenerate }) => {
    const result = await doGenerate();
    return { ...result, usage: correctUsage(result.usage) };
  },
  wrapStream: async ({ doStream }) => {
    const result = await doStream();
    return {
      ...result,
      stream: result.stream.pipeThrough(
        new TransformStream({
          transform(part, controller) {
            controller.enqueue(
              part.type === "finish" ? { ...part, usage: correctUsage(part.usage) } : part,
            );
          },
        }),
      ),
    };
  },
};
