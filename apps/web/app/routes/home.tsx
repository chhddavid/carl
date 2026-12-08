import { redirect } from "react-router";
import { authForm } from "../../src/auth-form.js";
import { servicesContext } from "../context.js";
import type { Route } from "./+types/home.js";

export async function loader({ request, context }: Route.LoaderArgs) {
  const { auth } = context.get(servicesContext)();
  if (await auth.session(request.headers)) return redirect("/app");
  return { signInFailed: new URL(request.url).searchParams.get("error") === "signin" };
}

export function action({ request, context }: Route.ActionArgs) {
  return authForm(request, context.get(servicesContext)(), "signIn");
}

export default function Home({ loaderData }: Route.ComponentProps) {
  return (
    <section className="card welcome welcome--branded" aria-labelledby="welcome-title">
      <title>Sign in | Carl</title>
      <div className="welcome-copy">
        <p className="eyebrow">AI coworker for Slack</p>
        <h1 id="welcome-title">Meet Carl</h1>
        <p className="sub">
          Tag @Carl in a thread and he does the work. Pay only for what he uses, from a prepaid
          balance.
        </p>
        <form method="post" action="/?index" className="row">
          <button className="btn dark" type="submit">
            Sign in with Slack
          </button>
        </form>
        <p
          className={loaderData.signInFailed ? "alert danger" : "fine"}
          role={loaderData.signInFailed ? "alert" : undefined}
        >
          {loaderData.signInFailed && "Slack sign-in didn’t finish. Try again. "}
          If Slack asks you to verify by email, finish that, then come back to this tab and sign in
          again.
        </p>
        <p className="fine">New here? Signing in creates your account.</p>
      </div>
      <div className="welcome-portrait">
        <img src="/assets/brand/carl-v1.png" width="512" height="512" alt="" />
      </div>
    </section>
  );
}
