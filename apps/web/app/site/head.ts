import { SITE_URL } from "../site.js";

interface Page {
  readonly path: string;
  readonly title: string;
  readonly description: string;
  readonly ogTitle?: string;
  readonly ogDescription?: string;
}

// Title, description, canonical URL and share tags for a public page.
export function pageMeta({
  path,
  title,
  description,
  ogTitle = title,
  ogDescription = description,
}: Page) {
  const url = SITE_URL + path;
  return [
    { title },
    { name: "description", content: description },
    { tagName: "link", rel: "canonical", href: url },
    { property: "og:type", content: "website" },
    { property: "og:site_name", content: "carl" },
    { property: "og:url", content: url },
    { property: "og:title", content: ogTitle },
    { property: "og:description", content: ogDescription },
    { property: "og:image", content: `${SITE_URL}/og.png?v=1` },
    { property: "og:image:width", content: "1200" },
    { property: "og:image:height", content: "630" },
    {
      property: "og:image:alt",
      content: "carl, an ai employee in your slack. the free, open-source viktor alternative.",
    },
    { name: "twitter:card", content: "summary_large_image" },
    { name: "twitter:title", content: ogTitle },
    { name: "twitter:description", content: ogDescription },
    { name: "twitter:image", content: `${SITE_URL}/og.png?v=1` },
    { name: "theme-color", content: "#ffffff" },
  ];
}
