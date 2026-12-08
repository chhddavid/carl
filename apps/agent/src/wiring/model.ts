import { createAnthropic } from "@ai-sdk/anthropic";
import { createOpenAI } from "@ai-sdk/openai";
import { ConfigError } from "@carl/core";
import type { ModelKeyProvider, ModelSpec, WorkspaceId } from "@carl/core";
import { createOpenRouter } from "@openrouter/ai-sdk-provider";
import { wrapLanguageModel } from "ai";
import { anthropicStoppedUsage } from "./anthropic-stopped.js";
import { openRouterStoppedUsage } from "./openrouter-stopped.js";
import { openRouterUsageMiddleware } from "./openrouter-usage.js";

type Provider = "anthropic" | "openrouter" | "openai";
type ModelKeys = Readonly<Partial<Record<Provider, string | undefined>>>;
const keyNames = {
  anthropic: "ANTHROPIC_API_KEY",
  openrouter: "OPENROUTER_API_KEY",
  openai: "OPENAI_API_KEY",
} as const;

class SdkModelKeyProvider implements ModelKeyProvider {
  constructor(
    private readonly keys: ModelKeys,
    private readonly fetcher?: typeof fetch,
    private readonly baseURLs?: Readonly<Partial<Record<Provider, string>>>,
  ) {}

  resolve(_workspaceId: WorkspaceId, spec: ModelSpec) {
    const { provider } = spec;
    if (provider !== "anthropic" && provider !== "openrouter" && provider !== "openai") {
      throw new ConfigError("apps/agent supports MODEL_PROVIDER=anthropic, openai or openrouter");
    }
    const apiKey = this.keys[provider];
    if (!apiKey) throw new ConfigError([keyNames[provider]]);
    const baseURL = this.baseURLs?.[provider];
    const fetcher = this.fetcher ?? fetch;
    const options = {
      apiKey,
      ...(baseURL === undefined ? {} : { baseURL }),
    };
    if (provider === "anthropic") {
      return Promise.resolve({
        model: createAnthropic({ ...options, fetch: fetcher })(spec.id),
        spec,
        stoppedUsage: anthropicStoppedUsage(fetcher, apiKey, spec.id, baseURL),
      });
    }
    if (provider === "openai") {
      // The model ID is the deployment name on OpenAI-compatible hosts such as Azure OpenAI.
      return Promise.resolve({
        model: createOpenAI({ ...options, fetch: fetcher }).chat(spec.id),
        spec,
      });
    }
    const tracked = openRouterStoppedUsage(fetcher, apiKey);
    return Promise.resolve({
      model: wrapLanguageModel({
        model: createOpenRouter({ ...options, fetch: tracked.fetch, compatibility: "strict" }).chat(
          spec.id,
        ),
        middleware: openRouterUsageMiddleware,
      }),
      spec,
      stoppedUsage: tracked.stoppedUsage,
    });
  }
}

/** Self-host: a key saved in App Home wins over the environment's key for that provider. */
export class ByokModelKeyProvider extends SdkModelKeyProvider {
  constructor(environment: ModelKeys, stored: Partial<ModelKeys>, fetcher?: typeof fetch) {
    super(
      {
        anthropic: stored.anthropic ?? environment.anthropic,
        openai: stored.openai ?? environment.openai,
        openrouter: stored.openrouter ?? environment.openrouter,
      },
      fetcher,
    );
  }
}

export class PlatformModelKeyProvider extends SdkModelKeyProvider {
  constructor(keys: ModelKeys, gateway?: string, fetcher?: typeof fetch, openaiBaseURL?: string) {
    const base = gateway?.replace(/\/+$/, "");
    super(keys, fetcher, {
      ...(base ? { anthropic: `${base}/anthropic/v1`, openrouter: `${base}/openrouter` } : {}),
      ...(openaiBaseURL ? { openai: openaiBaseURL.replace(/\/+$/, "") } : {}),
    });
  }
}
