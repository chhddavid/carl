import { nowContext } from "../context.js";
import { liveFigure } from "../guides/guides.server.js";
import type { Route } from "./+types/guide-figure.js";

// A guide's SVG figure, served from the guide's publish date like the page itself.
export function loader({ params, context }: Route.LoaderArgs) {
  const svg = liveFigure(params.slug, params.file, context.get(nowContext));
  if (svg === undefined) return new Response("Not found", { status: 404 });
  return new Response(svg, {
    headers: {
      "Content-Type": "image/svg+xml; charset=utf-8",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'",
    },
  });
}
