import { nowContext } from "../context.js";
import { live } from "../guides/guides.server.js";
import { modifiedDate } from "../guides/schedule.js";
import { SITE_URL } from "../site.js";
import type { Route } from "./+types/sitemap.js";

const PAGES = ["/", "/privacy", "/terms", "/security", "/support"];

// The public pages plus every live guide, with its last change. Guides join on their publish date.
export function loader({ context }: Route.LoaderArgs) {
  const guides = live(context.get(nowContext));
  const urls: { path: string; lastmod?: string | undefined }[] = [
    ...PAGES.map((path) => ({ path })),
    ...(guides.length
      ? [
          {
            path: "/guides",
            lastmod: guides
              .map((g) => modifiedDate(g))
              .sort()
              .at(-1),
          },
        ]
      : []),
    ...guides.map((g) => ({ path: `/guides/${g.slug}`, lastmod: modifiedDate(g) })),
  ];
  const body = urls
    .map(
      ({ path, lastmod }) =>
        `  <url><loc>${SITE_URL}${path}</loc>${lastmod ? `<lastmod>${lastmod}</lastmod>` : ""}</url>`,
    )
    .join("\n");
  return new Response(
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${body}\n</urlset>\n`,
    { headers: { "Content-Type": "application/xml; charset=utf-8" } },
  );
}
