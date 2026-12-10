import type { Guide } from "virtual:carl-guides";
import { SITE_URL } from "../site.js";

export type { Guide };

/**
 * Launch day of the guides (UTC). Guide N in the manifest goes live on launch day + (day - 1), at
 * 00:00 UTC: the Worker serves it and lists it in the hub, footer and sitemap only from then.
 * Before launch day no guide is served and /guides returns 404.
 */
export const GUIDES_LAUNCH_DAY = "2026-12-11";

/** The hub's sections, in order. */
export const CLUSTERS: readonly { readonly id: string; readonly label: string }[] = [
  { id: "slack-ai-agent", label: "Slack AI agents" },
  { id: "alternatives", label: "Alternatives" },
  { id: "integrations", label: "Integrations" },
  { id: "how-to", label: "How-to" },
  { id: "pricing", label: "Pricing" },
  { id: "self-host", label: "Self-hosting" },
];

const DAY_MS = 86_400_000;

/** Publish date (YYYY-MM-DD) of a guide released on `day` (1 = launch day). */
export function publishDate(day: number, launchDay = GUIDES_LAUNCH_DAY) {
  return new Date(Date.parse(`${launchDay}T00:00:00Z`) + (day - 1) * DAY_MS)
    .toISOString()
    .slice(0, 10);
}

export const isLive = (guide: Pick<Guide, "day">, now: number, launchDay = GUIDES_LAUNCH_DAY) =>
  now >= Date.parse(`${publishDate(guide.day, launchDay)}T00:00:00Z`);

/** Last change: the content's own update date, never earlier than the publish date. */
export function modifiedDate(guide: Pick<Guide, "day" | "updated">, launchDay = GUIDES_LAUNCH_DAY) {
  const published = publishDate(guide.day, launchDay);
  return guide.updated > published ? guide.updated : published;
}

export function liveGuides<T extends Pick<Guide, "day" | "rank">>(
  all: readonly T[],
  now: number,
  launchDay = GUIDES_LAUNCH_DAY,
) {
  return all.filter((g) => isLive(g, now, launchDay)).sort((a, b) => a.rank - b.rank);
}

/** Up to 5 live guides to read next (3 or more when there are enough): the manifest's picks,
 * then the same cluster, then the top guides. */
export function relatedGuides<T extends Pick<Guide, "slug" | "cluster" | "related">>(
  guide: T,
  live: readonly T[],
) {
  const bySlug = new Map(live.map((g) => [g.slug, g]));
  const picked = new Map<string, T>();
  const add = (g: T | undefined) => {
    if (g && g.slug !== guide.slug && picked.size < 5) picked.set(g.slug, g);
  };
  for (const slug of guide.related) add(bySlug.get(slug));
  if (picked.size < 3) for (const g of live) if (g.cluster === guide.cluster) add(g);
  for (const g of live) if (picked.size < 3) add(g);
  return [...picked.values()];
}

/** Links to guides that are not live yet become plain text, so no live page links to a 404. */
export function unlinkUnpublished(html: string, liveSlugs: ReadonlySet<string>) {
  return html.replace(
    /<a href="\/guides\/[^"]*" data-guide="([\w-]+)">([\s\S]*?)<\/a>/g,
    (link, slug: string, text: string) => (liveSlugs.has(slug) ? link : text),
  );
}

const guideUrl = (slug: string) => `${SITE_URL}/guides/${slug}`;

/** Article, FAQPage and BreadcrumbList structured data for a guide page. */
export function guideJsonLd(guide: Guide, launchDay = GUIDES_LAUNCH_DAY) {
  const url = guideUrl(guide.slug);
  const carl = {
    "@type": "Organization",
    name: "Carl",
    url: SITE_URL,
    logo: `${SITE_URL}/assets/apple-touch-icon.png`,
  };
  const article = {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: guide.h1,
    description: guide.description,
    image: [new URL(guide.image, SITE_URL).href],
    datePublished: publishDate(guide.day, launchDay),
    dateModified: modifiedDate(guide, launchDay),
    author: carl,
    publisher: carl,
    mainEntityOfPage: { "@type": "WebPage", "@id": url },
    url,
    keywords: guide.keyword,
    wordCount: guide.words,
  };
  const breadcrumbs = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: `${SITE_URL}/` },
      { "@type": "ListItem", position: 2, name: "Guides", item: `${SITE_URL}/guides` },
      { "@type": "ListItem", position: 3, name: guide.h1, item: url },
    ],
  };
  const faq = guide.faq.length
    ? {
        "@context": "https://schema.org",
        "@type": "FAQPage",
        mainEntity: guide.faq.map(({ q, a }) => ({
          "@type": "Question",
          name: q,
          acceptedAnswer: { "@type": "Answer", text: a },
        })),
      }
    : undefined;
  return faq ? [article, faq, breadcrumbs] : [article, breadcrumbs];
}

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

/** "11 December 2026", the site's date style. */
export function formatDate(date: string) {
  const [y = "", m = "1", d = "1"] = date.split("-");
  return `${String(Number(d))} ${MONTHS[Number(m) - 1] ?? ""} ${y}`;
}
