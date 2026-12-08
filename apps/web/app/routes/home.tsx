import { redirect } from "react-router";
import { authForm } from "../../src/auth-form.js";
import { servicesContext } from "../context.js";
import { REPO_URL } from "../site.js";
import type { Route } from "./+types/home.js";

export async function loader({ request, context }: Route.LoaderArgs) {
  const { auth } = context.get(servicesContext)();
  if (await auth.session(request.headers)) return redirect("/app");
  return { signInFailed: new URL(request.url).searchParams.get("error") === "signin" };
}

export function action({ request, context }: Route.ActionArgs) {
  return authForm(request, context.get(servicesContext)(), "signIn");
}

const features = [
  ["Answers in the thread", "Ask a question and Carl replies where you asked it."],
  ["Catches you up", "Ask Carl to summarize a long thread or channel discussion."],
  ["Turns notes into action items", "Each item gets an owner and a due date."],
  [
    "Runs scheduled posts",
    "Set reminders and recurring posts. Carl asks you to confirm before creating one.",
  ],
  [
    "Uses your tools",
    "Connect Linear or Tavily for read-only lookups and web research with sources.",
  ],
  [
    "Fixes bugs (optional)",
    "Connect GitHub and Carl opens a pull request for an issue, with the test result.",
  ],
] as const;

export default function Home({ loaderData }: Route.ComponentProps) {
  return (
    <>
      <title>Carl | AI coworker for Slack</title>
      <section className="card welcome welcome--branded" aria-labelledby="welcome-title">
        <div className="welcome-copy">
          <p className="eyebrow">Open-source AI coworker for Slack</p>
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
            If Slack asks you to verify by email, finish that, then come back to this tab and sign
            in again.
          </p>
          <p className="fine">New here? Signing in creates your account.</p>
        </div>
        <div className="welcome-portrait">
          <img src="/assets/brand/carl-v1.png" width="512" height="512" alt="" />
        </div>
      </section>

      <section className="card" aria-labelledby="features-title">
        <h2 id="features-title">What Carl does</h2>
        <ul className="features">
          {features.map(([title, detail]) => (
            <li key={title}>
              <h3>{title}</h3>
              <p className="fine">{detail}</p>
            </li>
          ))}
        </ul>
      </section>

      <section className="card" aria-labelledby="install-title">
        <h2 id="install-title">Add Carl to your Slack workspace</h2>
        <ol className="setup-steps">
          <li>
            <h3>Sign in with Slack</h3>
            <p className="fine">
              Use the button above. A workspace owner or admin needs to add Carl.
            </p>
          </li>
          <li>
            <h3>Choose Add to Slack</h3>
            <p className="fine">
              On your dashboard, choose <strong>Add to Slack</strong> and approve Carl’s
              permissions.
            </p>
          </li>
          <li>
            <h3>Add credits</h3>
            <p className="fine">
              Buy a prepaid credit pack by card through Stripe. Carl only spends prepaid credit.
            </p>
          </li>
          <li>
            <h3>Mention @Carl</h3>
            <p className="fine">
              Tag @Carl in any channel or thread, or send him a direct message. Invite Carl to
              private channels first.
            </p>
          </li>
        </ol>
        <p className="fine">
          Prefer to run it yourself? Carl is open source.{" "}
          <a href={`${REPO_URL}#set-up-carl`}>Self-host Carl on Cloudflare</a>.
        </p>
      </section>
    </>
  );
}
