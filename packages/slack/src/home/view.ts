import type { AnyHomeTabBlock, HomeTabView } from "slack-web-api-client";

/** One part of App Home: a list of Block Kit blocks. */
export type HomeSection = readonly AnyHomeTabBlock[];

/** Slack rejects a Home tab view with more than 100 blocks. */
export const HOME_BLOCK_LIMIT = 100;

export function blockCount(sections: readonly HomeSection[]) {
  return sections.reduce((total, blocks) => total + blocks.length, 0);
}

/** Section builders size the memory list to fit; this cut is the last resort. */
export function homeView(sections: readonly HomeSection[]): HomeTabView {
  return { type: "home", blocks: sections.flat().slice(0, HOME_BLOCK_LIMIT) };
}
