import { autoTopUpSection } from "./auto-top-up.js";
import { connectionsSection } from "./connections.js";
import { introSection } from "./intro.js";
import type { HomeLearning } from "./intro.js";
import { learningSection } from "./learning.js";
import { memorySection } from "./memory.js";
import { modelKeySection, modelSection } from "./model.js";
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
  const { isAdmin } = state;
  const sections = [
    introSection(mascotUrl, learning),
    ...(isAdmin && learning?.channels ? [learningSection(learning.channels)] : []),
    modelSection(state.model, isAdmin),
    ...(state.modelKeys ? [modelKeySection(state.modelKeys, isAdmin)] : []),
    connectionsSection(state.connections),
    spendSection(state.spend, isAdmin),
    ...(isAdmin && state.autoTopUp ? [autoTopUpSection(state.autoTopUp)] : []),
  ];
  const room = HOME_BLOCK_LIMIT - blockCount(sections);
  return [...sections, memorySection(state.memory, isAdmin, room)];
}
