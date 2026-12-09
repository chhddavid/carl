import { DocPage } from "../site/doc-page.js";
import { pageMeta } from "../site/head.js";
import type { Route } from "./+types/support.js";
import { SITE_URL, SUPPORT_URL, REPO_URL, SUPPORT_EMAIL } from "../site.js";

export const meta: Route.MetaFunction = () =>
  pageMeta({
    path: "/support",
    title: "support | carl",
    description: "Get help with Carl: email support@hirecarl.com or open an issue on GitHub.",
  });

export default function Support() {
  return (
    <DocPage
      eyebrow="support"
      title="get help with carl."
      lede="Something not working, or a question about your account? We’re happy to help."
    >
      <div className="doc-cards">
        <article className="card">
          <h3>Email us</h3>
          <p>
            For account, billing, install and privacy questions. Include your Slack workspace name.
          </p>
          <a className="btn btn-dark btn-sm" href={`mailto:${SUPPORT_EMAIL}`}>
            {SUPPORT_EMAIL}
          </a>
        </article>
        <article className="card">
          <h3>Open an issue</h3>
          <p>
            For bugs and feature requests. Please don’t post tokens, keys or private messages in an
            issue.
          </p>
          <a className="btn btn-white btn-sm" href={SUPPORT_URL}>
            GitHub issues
          </a>
        </article>
      </div>

      <h2>Common questions</h2>
      <h3>How do I add Carl to Slack?</h3>
      <p>
        Choose <strong>add to slack</strong> on <a href={SITE_URL}>hirecarl.com</a> and sign in with
        Slack. On your dashboard, choose <strong>Add to Slack</strong> and approve Carl’s access.
        Then invite him to a channel with <code>/invite @Carl</code>.
      </p>
      <h3>Carl doesn’t reply</h3>
      <p>
        Check that Carl is in the channel, that you mentioned <code>@Carl</code>, and that your
        workspace has credits or a working key. If it still doesn’t work, email us with the channel
        and time of the message.
      </p>
      <h3>How do I remove Carl and my data?</h3>
      <p>
        Uninstall Carl from your Slack workspace’s app settings. We delete the workspace’s stored
        data within 24 hours, as described in the <a href="/privacy">privacy policy</a>. To ask for
        deletion at any other time, email <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>.
      </p>
      <h3>I’m self-hosting Carl</h3>
      <p>
        Follow the <a href="/start.md">self-host guide</a> and the setup guide in the{" "}
        <a href={REPO_URL}>repository</a>. Questions and bugs go to{" "}
        <a href={SUPPORT_URL}>GitHub issues</a>.
      </p>
      <h3>Found a security problem?</h3>
      <p>
        Please don’t open a public issue. See the <a href="/security">security page</a> for how to
        report it privately.
      </p>
    </DocPage>
  );
}
