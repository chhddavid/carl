import { aiModeSection } from "./ai-mode.js";
import { autoTopUpSection } from "./auto-top-up.js";
import { connectionsSection } from "./connections.js";
import { instructionsSection } from "./instructions.js";
import { introSection } from "./intro.js";
import type { HomeLearning } from "./intro.js";
import { memorySection } from "./memory.js";
import { modelKeySection, modelSection } from "./model.js";
import { receiptsSection } from "./receipts.js";
import { spendSection } from "./spend.js";
import type { HomeState } from "./types.js";
import { HOME_BLOCK_LIMIT, blockCount } from "./view.js";
import type { HomeSection } from "./view.js";

/** Intro, then settings. Members get read-only sections. Memory shrinks to fit the view. */
export function homeSections(
  state: HomeState,
  mascotUrl: string,
  learning?: HomeLearning,
): HomeSection[] {
  const { isAdmin, aiMode, modelKeys } = state;
  const hasKey = modelKeys?.providers.some(({ status }) => status === "stored") ?? false;
  const sections = [
    introSection(mascotUrl, learning),
    ...(aiMode ? [aiModeSection(aiMode, isAdmin, hasKey)] : []),
    modelSection(state.model, isAdmin),
    // On hosted, keys only matter to the admins who can switch to their own.
    ...(modelKeys && (!aiMode || isAdmin) ? [modelKeySection(modelKeys, isAdmin)] : []),
    instructionsSection(state.instructions, isAdmin),
    connectionsSection(state.connections),
    spendSection(state.spend, isAdmin),
    ...(isAdmin && state.autoTopUp ? [autoTopUpSection(state.autoTopUp)] : []),
    ...(state.receipts ? [receiptsSection(state.receipts)] : []),
  ];
  const room = HOME_BLOCK_LIMIT - blockCount(sections);
  return [...sections, memorySection(state.memory, isAdmin, room)];
}
