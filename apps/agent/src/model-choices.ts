import type { ModelProvider, ModelSpec } from "@carl/core";
import { PRICED_MODELS } from "@carl/metering";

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
