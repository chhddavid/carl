import type { ModelProvider, ModelSpec } from "@carl/core";
import { DEFAULT_MODEL_ID, PRICED_MODELS } from "@carl/metering";

/**
 * Models an admin may choose: priced, served by apps/agent and with a key.
 * Hosted workspaces pay for usage, so free models are left out, and hosted Carl never routes
 * through OpenRouter.
 */
export function modelChoices(hosted: boolean, hasKey: (provider: ModelProvider) => boolean) {
  return PRICED_MODELS.flatMap(({ spec, free }) =>
    hasKey(spec.provider) && !(hosted && (free || spec.provider === "openrouter")) ? [spec] : [],
  );
}

export function sameModel(left: ModelSpec, right: ModelSpec) {
  return left.provider === right.provider && left.id === right.id;
}

/**
 * On a workspace's own key, the model Carl starts with for each provider: the everyday mid-tier
 * one, so the workspace never pays top-tier rates without an admin choosing them.
 */
const ownKeyDefaults: readonly ModelSpec[] = [
  { provider: "anthropic", id: DEFAULT_MODEL_ID },
  { provider: "openai", id: "gpt-6.1-sol" },
  { provider: "google", id: "gemini-4-hydrogen" },
  { provider: "openrouter", id: "anthropic/claude-sonnet-5.5" },
  { provider: "bedrock", id: "global.anthropic.claude-sonnet-5-5" },
];

/** The first option that is its provider's everyday model, else the first option. */
export function ownKeyDefault(options: readonly ModelSpec[]): ModelSpec | undefined {
  return (
    options.find((spec) => ownKeyDefaults.some((chosen) => sameModel(chosen, spec))) ?? options[0]
  );
}
