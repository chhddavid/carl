import { guides } from "virtual:carl-guides";
import type { Guide } from "./schedule.js";
import { liveGuides, relatedGuides, unlinkUnpublished } from "./schedule.js";

const all: readonly Guide[] = guides;

/** Guides that are live at `now`, in shortlist order. */
export const live = (now: number) => liveGuides(all, now);

/** A live guide with its page HTML and related guides, or undefined (the page then 404s). */
export function liveGuide(slug: string, now: number) {
  const current = live(now);
  const guide = current.find((g) => g.slug === slug);
  if (!guide) return undefined;
  const html = unlinkUnpublished(guide.html, new Set(current.map((g) => g.slug)));
  return { guide: { ...guide, html }, related: relatedGuides(guide, current) };
}
