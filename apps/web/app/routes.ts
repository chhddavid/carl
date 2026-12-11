import { index, layout, route } from "@react-router/dev/routes";
import type { RouteConfig } from "@react-router/dev/routes";

export default [
  // Public site: landing page, legal and help pages.
  layout("routes/site-layout.tsx", [
    index("routes/home.tsx"),
    route("privacy", "routes/privacy.tsx"),
    route("terms", "routes/terms.tsx"),
    route("security", "routes/security.tsx"),
    route("support", "routes/support.tsx"),
    route("guides", "routes/guides.tsx"),
    route("guides/:slug", "routes/guide.tsx"),
    route("*", "routes/not-found.tsx"),
  ]),
  // Live guides and the public pages, for search engines.
  route("sitemap.xml", "routes/sitemap.tsx"),
  route("guides/:slug/img/:file", "routes/guide-figure.tsx"),
  // Signed-in app.
  layout("routes/app-layout.tsx", [
    route("app", "routes/dashboard.tsx"),
    route("app/usage", "routes/usage.tsx"),
    route("app/connections", "routes/connections.tsx"),
  ]),
] satisfies RouteConfig;
