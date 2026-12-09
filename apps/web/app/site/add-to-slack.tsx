import type { ReactNode } from "react";
import { useRouteLoaderData } from "react-router";

// Signed-out visitors start Sign in with Slack right away (the landing page's action), then land on
// /app, where they add Carl to a workspace. Signed-in visitors go straight to /app.
export function AddToSlack({
  className,
  children,
}: {
  readonly className?: string;
  readonly children: ReactNode;
}) {
  const signedIn = useSignedIn();
  if (signedIn) {
    return (
      <a className={className} href="/app">
        {children}
      </a>
    );
  }
  return (
    <form className="sts-form" method="post" action="/?index">
      <button className={className} type="submit">
        {children}
      </button>
    </form>
  );
}

function useSignedIn() {
  const data = useRouteLoaderData<{ signedIn: boolean }>("routes/site-layout");
  return data?.signedIn ?? false;
}
