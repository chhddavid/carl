import type { ModelSpec } from "@carl/core";
import { PRICED_MODELS } from "@carl/metering";
import type { KeyProvider } from "@carl/slack";
import { keyProvider } from "./workspace-settings.js";

/**
 * Models an admin may choose: priced, served by apps/agent and with a key.
 * Hosted workspaces pay for usage, so free models are left out.
 */
export function modelChoices(hosted: boolean, hasKey: (provider: KeyProvider) => boolean) {
  return PRICED_MODELS.flatMap(({ spec, free }) => {
    const provider = keyProvider.safeParse(spec.provider);
    return provider.success && hasKey(provider.data) && !(hosted && free) ? [spec] : [];
  });
}

export function sameModel(left: ModelSpec, right: ModelSpec) {
  return left.provider === right.provider && left.id === right.id;
}
