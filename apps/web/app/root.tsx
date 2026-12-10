import { siteIntegrationsContext } from "./context.js";
import type { Route } from "./+types/root.js";
import type { ReactNode } from "react";
import { Links, Meta, Outlet, Scripts } from "react-router";

// The HTML shell. The public site (routes/site-layout.tsx) and the signed-in app
// (routes/app-layout.tsx) each bring their own header, footer and styles.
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
        {children}
        <Scripts />
      </body>
    </html>
  );
}

export function loader({ context }: Route.LoaderArgs) {
  return context.get(siteIntegrationsContext);
}

export default function App({ loaderData }: Route.ComponentProps) {
  return (
    <>
      <Outlet />
      {loaderData.feedback && (
        <script async src="/_fb/w.js" data-project="hirecarl" data-lang="en" />
      )}
      {loaderData.gaMeasurementId && (
        <>
          <script
            async
            src={`https://www.googletagmanager.com/gtag/js?id=${loaderData.gaMeasurementId}`}
          />
          <script async src="/assets/ga-v1.js" data-id={loaderData.gaMeasurementId} />
        </>
      )}
      {loaderData.rumToken && (
        <script
          defer
          src="https://static.cloudflareinsights.com/beacon.min.js"
          data-cf-beacon={JSON.stringify({ token: loaderData.rumToken })}
        />
      )}
    </>
  );
}

export function ErrorBoundary() {
  return (
    <main>
      <title>Something went wrong | Carl</title>
      <h1>Something went wrong</h1>
      <p>
        Try again in a moment, or go back to <a href="/">hirecarl.com</a>.
      </p>
    </main>
  );
}
