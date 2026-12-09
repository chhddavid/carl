import type { ReactNode } from "react";
import { Outlet, isRouteErrorResponse, useRouteError } from "react-router";
import { REPO_URL, SUPPORT_EMAIL } from "../site.js";
import stylesheet from "../styles.css?url";

const carlMark = "/assets/brand/carl-mark-v1.png";

// Signed-in pages: the dashboard and usage. They keep their own look, separate from the public site.
export const links = () => [
  { rel: "stylesheet", href: stylesheet },
  { rel: "icon", href: "/assets/brand/favicon-v1.ico", sizes: "16x16 32x32 48x48" },
  { rel: "icon", href: carlMark, type: "image/png", sizes: "64x64" },
  { rel: "apple-touch-icon", href: "/assets/brand/apple-touch-icon-v1.png", sizes: "180x180" },
];

function Chrome({ children }: { readonly children: ReactNode }) {
  return (
    <>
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
          <a href="/terms">Terms</a>
          <a href="/support">Support</a>
          <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>
          <a href={REPO_URL}>Source on GitHub</a>
        </nav>
      </footer>
    </>
  );
}

export default function AppLayout() {
  return (
    <Chrome>
      <Outlet />
    </Chrome>
  );
}

export function ErrorBoundary() {
  const error = useRouteError();
  const title =
    isRouteErrorResponse(error) && error.status === 404
      ? "Page not found"
      : "Could not load this page";
  return (
    <Chrome>
      <section className="card welcome">
        <title>{`${title} | Carl`}</title>
        <h1>{title}</h1>
        <p className="sub">Something went wrong on our side. Try again in a moment.</p>
        <div className="row">
          <a className="btn ghost" href="/app">
            Back to Carl
          </a>
        </div>
      </section>
    </Chrome>
  );
}
