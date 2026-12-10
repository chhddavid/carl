import { Outlet } from "react-router";
import { nowContext, servicesContext } from "../context.js";
import { live } from "../guides/guides.server.js";
import { DocPage } from "../site/doc-page.js";
import { SiteFooter } from "../site/site-footer.js";
import { SiteNav } from "../site/site-nav.js";
import docs from "../site/docs.css?url";
import receipt from "../site/receipt.css?url";
import site from "../site/site.css?url";
import type { Route } from "./+types/site-layout.js";

// Public pages: the landing page and the legal and help pages.
export const links: Route.LinksFunction = () => [
  { rel: "icon", href: "/favicon.ico?v=1", sizes: "any" },
  { rel: "icon", type: "image/png", href: "/assets/favicon-32.png?v=1", sizes: "32x32" },
  { rel: "apple-touch-icon", href: "/assets/apple-touch-icon.png?v=1" },
  { rel: "preconnect", href: "https://api.fontshare.com" },
  { rel: "preconnect", href: "https://fonts.googleapis.com" },
  { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
  {
    rel: "stylesheet",
    href: "https://api.fontshare.com/v2/css?f[]=general-sans@400,500,600&display=swap",
  },
  {
    rel: "stylesheet",
    href: "https://fonts.googleapis.com/css2?family=Geist+Mono:wght@400;500&family=Lato:wght@400;700;900&family=Pixelify+Sans:wght@600;700&display=swap",
  },
  { rel: "stylesheet", href: site },
  { rel: "stylesheet", href: receipt },
  { rel: "stylesheet", href: docs },
];

export async function loader({ request, context }: Route.LoaderArgs) {
  // The public pages must render even if sign-in is unavailable, so treat errors as signed out.
  const session = await context
    .get(servicesContext)()
    .auth.session(request.headers)
    .catch(() => null);
  // The footer lists the top 5 live guides.
  const guides = live(context.get(nowContext))
    .slice(0, 5)
    .map(({ slug, keyword }) => ({ slug, label: keyword }));
  return { signedIn: Boolean(session), guides };
}

export default function SiteLayout({ loaderData }: Route.ComponentProps) {
  return (
    <>
      <SiteNav />
      <Outlet />
      <SiteFooter guides={loaderData.guides} />
    </>
  );
}

export function ErrorBoundary() {
  return (
    <DocPage
      eyebrow="error"
      title="something went wrong."
      lede={
        <>
          we couldn’t load this page. try again in a moment, or go back to the{" "}
          <a href="/">home page</a>.
        </>
      }
    />
  );
}
