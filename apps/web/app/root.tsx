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

export default function App() {
  return <Outlet />;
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
