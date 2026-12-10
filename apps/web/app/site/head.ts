import { SITE_URL } from "../site.js";

interface Page {
  readonly path: string;
  readonly title: string;
  readonly description: string;
  readonly ogTitle?: string;
  readonly ogDescription?: string;
  /** Share image: a path on this site, 1200x630. Defaults to the site card. */
  readonly image?: string;
  readonly imageAlt?: string;
  readonly type?: "website" | "article";
}

const SITE_IMAGE_ALT =
  "carl, an ai employee in your slack. the free, open-source viktor alternative.";

// Title, description, canonical URL and share tags for a public page.
export function pageMeta({
  path,
  title,
  description,
  ogTitle = title,
  ogDescription = description,
  image = "/og.png?v=1",
  imageAlt = SITE_IMAGE_ALT,
  type = "website",
}: Page) {
  const url = SITE_URL + path;
  const imageUrl = new URL(image, SITE_URL).href;
  return [
    { title },
    { name: "description", content: description },
    { tagName: "link", rel: "canonical", href: url },
    { property: "og:type", content: type },
    { property: "og:site_name", content: "carl" },
    { property: "og:url", content: url },
    { property: "og:title", content: ogTitle },
    { property: "og:description", content: ogDescription },
    { property: "og:image", content: imageUrl },
    { property: "og:image:width", content: "1200" },
    { property: "og:image:height", content: "630" },
    { property: "og:image:alt", content: imageAlt },
    { name: "twitter:card", content: "summary_large_image" },
    { name: "twitter:title", content: ogTitle },
    { name: "twitter:description", content: ogDescription },
    { name: "twitter:image", content: imageUrl },
    { name: "theme-color", content: "#ffffff" },
  ];
}
