import { describe, expect, it } from "vitest";
import manifest from "../content/guides/manifest.json";
import {
  GUIDES_LAUNCH_DAY,
  guideJsonLd,
  isLive,
  liveGuides,
  modifiedDate,
  publishDate,
  relatedGuides,
  unlinkUnpublished,
} from "../app/guides/schedule.js";
import type { Guide } from "../app/guides/schedule.js";

const at = (iso: string) => Date.parse(iso);

const guide = (slug: string, day: number, extra: Partial<Guide> = {}): Guide => ({
  slug,
  rank: day,
  day,
  cluster: "integrations",
  title: `${slug} | Carl`,
  description: `About ${slug}.`,
  h1: `About ${slug}`,
  keyword: slug,
  related: [],
  faq: [],
  updated: "2026-01-01",
  words: 2000,
  html: "",
  image: `/assets/${slug}.png`,
  ...extra,
});

describe("guide release schedule", () => {
  it("publishes day N on launch day + N - 1, at midnight UTC", () => {
    expect(publishDate(1, "2026-12-11")).toBe("2026-12-11");
    expect(publishDate(7, "2026-12-11")).toBe("2026-12-17");
    expect(publishDate(3, "2026-12-30")).toBe("2027-01-01");
    const day2 = guide("b", 2);
    expect(isLive(day2, at("2026-12-11T23:59:59Z"), "2026-12-11")).toBe(false);
    expect(isLive(day2, at("2026-12-12T00:00:00Z"), "2026-12-11")).toBe(true);
  });

  it("lists only live guides, in shortlist order", () => {
    const all = [guide("c", 3), guide("a", 1), guide("b", 2)];
    expect(liveGuides(all, at("2026-12-10T12:00:00Z"), "2026-12-11")).toEqual([]);
    expect(liveGuides(all, at("2026-12-12T08:00:00Z"), "2026-12-11").map((g) => g.slug)).toEqual([
      "a",
      "b",
    ]);
  });

  it("never dates a change before the publish date", () => {
    expect(modifiedDate(guide("a", 2, { updated: "2026-12-01" }), "2026-12-11")).toBe("2026-12-12");
    expect(modifiedDate(guide("a", 2, { updated: "2026-12-20" }), "2026-12-11")).toBe("2026-12-20");
  });

  it("has a valid launch day", () => {
    expect(GUIDES_LAUNCH_DAY).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(Number.isNaN(Date.parse(GUIDES_LAUNCH_DAY))).toBe(false);
  });
});

describe("related guides", () => {
  const live = [
    guide("a", 1),
    guide("b", 1, { cluster: "pricing" }),
    guide("c", 1),
    guide("d", 1, { cluster: "pricing" }),
    guide("e", 1),
    guide("f", 1),
    guide("g", 1),
  ];

  it("uses the manifest's live picks first, then the same cluster", () => {
    const current = guide("a", 1, { related: ["d", "not-live"] });
    expect(relatedGuides(current, live).map((g) => g.slug)).toEqual(["d", "c", "e", "f", "g"]);
  });

  it("fills up to 3 from the top guides when the cluster is small", () => {
    const current = guide("b", 1, { cluster: "pricing" });
    expect(relatedGuides(current, live).map((g) => g.slug)).toEqual(["d", "a", "c"]);
  });

  it("shows at most 5 and never the guide itself", () => {
    const current = guide("a", 1, { related: ["a", "b", "c", "d", "e", "f", "g"] });
    expect(relatedGuides(current, live).map((g) => g.slug)).toEqual(["b", "c", "d", "e", "f"]);
  });
});

it("turns links to guides that are not live into plain text", () => {
  const html =
    '<p>See <a href="/guides/a" data-guide="a">A</a> and <a href="/guides/b#x" data-guide="b">the <code>B</code> guide</a>.</p>';
  expect(unlinkUnpublished(html, new Set(["a"]))).toBe(
    '<p>See <a href="/guides/a" data-guide="a">A</a> and the <code>B</code> guide.</p>',
  );
});

it("describes a guide as an Article, FAQPage and BreadcrumbList", () => {
  const ld = guideJsonLd(
    guide("slack-mcp-server", 2, { faq: [{ q: "What is it?", a: "A server." }] }),
    "2026-12-11",
  );
  expect(ld.map((item) => item["@type"])).toEqual(["Article", "FAQPage", "BreadcrumbList"]);
  const [article, faq, crumbs] = ld;
  expect(article).toMatchObject({
    "@context": "https://schema.org",
    headline: "About slack-mcp-server",
    datePublished: "2026-12-12",
    dateModified: "2026-12-12",
    image: ["https://hirecarl.com/assets/slack-mcp-server.png"],
    mainEntityOfPage: { "@id": "https://hirecarl.com/guides/slack-mcp-server" },
  });
  expect(faq).toMatchObject({
    mainEntity: [
      { "@type": "Question", name: "What is it?", acceptedAnswer: { text: "A server." } },
    ],
  });
  expect(crumbs).toMatchObject({
    itemListElement: [
      { position: 1, item: "https://hirecarl.com/" },
      { position: 2, item: "https://hirecarl.com/guides" },
      { position: 3, item: "https://hirecarl.com/guides/slack-mcp-server" },
    ],
  });
  expect(guideJsonLd(guide("x", 1)).map((item) => item["@type"])).toEqual([
    "Article",
    "BreadcrumbList",
  ]);
});

describe("guide content", () => {
  const pages = import.meta.glob<string>("../content/guides/*.md", {
    query: "?raw",
    import: "default",
    eager: true,
  });
  const cards = import.meta.glob("../content/guides/og/*.png", { eager: true });

  it("has a page, a share card and complete metadata for every guide", () => {
    for (const g of manifest) {
      expect(pages[`../content/guides/${g.slug}.md`], g.slug).toBeTypeOf("string");
      expect(cards[`../content/guides/og/${g.slug}.png`], g.slug).toBeDefined();
      expect(g.title_tag, g.slug).not.toBe("");
      expect(g.meta_description, g.slug).not.toBe("");
      expect(g.day, g.slug).toBeGreaterThanOrEqual(1);
      expect(g.day, g.slug).toBeLessThanOrEqual(7);
    }
    expect(new Set(manifest.map((g) => g.slug)).size).toBe(manifest.length);
  });

  it("never says pre-release, beta or FSL", () => {
    const text = [...Object.values(pages), JSON.stringify(manifest)].join("\n");
    expect(text).not.toMatch(/pre-?release|\bbeta\b|\bFSL\b/i);
  });
});
