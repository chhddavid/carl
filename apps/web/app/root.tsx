import type { ReactNode } from "react";
import { Links, Meta, Outlet, Scripts, isRouteErrorResponse, useRouteError } from "react-router";
import { REPO_URL, SUPPORT_EMAIL, SUPPORT_URL } from "./site.js";
import stylesheet from "./styles.css?url";

const carlMark = "/assets/brand/carl-mark-v1.png";

export const links = () => [
  { rel: "stylesheet", href: stylesheet },
  { rel: "icon", href: "/assets/brand/favicon-v1.ico", sizes: "16x16 32x32 48x48" },
  { rel: "icon", href: carlMark, type: "image/png", sizes: "64x64" },
  { rel: "apple-touch-icon", href: "/assets/brand/apple-touch-icon-v1.png", sizes: "180x180" },
];

export function Layout({ children }: { readonly children: ReactNode }) {
  return (
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <Meta />
        <Links />
      </head>
      <body>
        <a className="skip-link" href="#main">
          Skip to content
        </a>
        <header className="site-header">
          <a className="logo" href="/">
            <img src={carlMark} width="28" height="28" alt="" />
            Carl
          </a>
        </header>
        <main id="main" tabIndex={-1}>
          {children}
        </main>
        <footer className="site-footer">
          <nav aria-label="Site">
            <a href="/privacy">Privacy</a>
            <a href={SUPPORT_URL}>Support</a>
            <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>
            <a href={REPO_URL}>Source on GitHub</a>
          </nav>
        </footer>
        <Scripts />
      </body>
    </html>
  );
}

export default function App() {
  return <Outlet />;
}

export function ErrorBoundary() {
  const error = useRouteError();
  const title =
    isRouteErrorResponse(error) && error.status === 404
      ? "Page not found"
      : "Could not load this page";
  return (
    <section className="card welcome">
      <title>{`${title} | Carl`}</title>
      <h1>{title}</h1>
      <p className="sub">Something went wrong on our side. Try again in a moment.</p>
      <div className="row">
        <a className="btn ghost" href="/">
          Back to Carl
        </a>
      </div>
    </section>
  );
}
