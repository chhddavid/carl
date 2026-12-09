import { DocPage } from "../site/doc-page.js";
import { pageMeta } from "../site/head.js";
import type { Route } from "./+types/security.js";
import { REPO_URL, SECURITY_ADVISORY_URL, SUPPORT_EMAIL } from "../site.js";

export const meta: Route.MetaFunction = () =>
  pageMeta({
    path: "/security",
    title: "security | carl",
    description: "How to report a vulnerability in Carl, and where the hosted service stores data.",
  });

export default function Security() {
  return (
    <DocPage
      eyebrow="security"
      title="security."
      lede="How to report a vulnerability in Carl, and how the hosted service keeps your data."
    >
      <div className="doc-cards">
        <article className="card">
          <h3>Report it privately on GitHub</h3>
          <p>
            The best way. Open a private security advisory on the Carl repository. Only the
            maintainers can see it.
          </p>
          <a className="btn btn-dark btn-sm" href={SECURITY_ADVISORY_URL}>
            report a vulnerability
          </a>
        </article>
        <article className="card">
          <h3>Or email us</h3>
          <p>If you can’t use GitHub, email the details to {SUPPORT_EMAIL}.</p>
          <a
            className="btn btn-white btn-sm"
            href={`mailto:${SUPPORT_EMAIL}?subject=Security%20report`}
          >
            {SUPPORT_EMAIL}
          </a>
        </article>
      </div>

      <h2>Reporting a vulnerability</h2>
      <p>
        Please don’t open a public issue for a security problem. Report it through{" "}
        <a href={SECURITY_ADVISORY_URL}>GitHub private vulnerability reporting</a> on{" "}
        <a href={REPO_URL}>github.com/chhddavid/carl</a>, or email{" "}
        <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>.
      </p>
      <p>Helpful details to include:</p>
      <ul>
        <li>what the problem is and what an attacker could do with it</li>
        <li>steps to reproduce it, or a proof of concept</li>
        <li>whether it affects the hosted service at hirecarl.com, self-hosted Carl, or both</li>
      </ul>
      <p>
        We aim to acknowledge reports within 3 business days and to ship a fix or mitigation for
        confirmed high-severity issues within 14 days. Carl is pre-release, so only the latest{" "}
        <code>main</code> is supported. Please give us a reasonable time to fix a problem before you
        share it publicly, and don’t access other people’s data or disrupt the service while
        testing.
      </p>

      <h2>Where data is stored</h2>
      <p>
        Hosted Carl runs entirely on <strong>Cloudflare</strong>. Workspace data, such as settings,
        encrypted tokens and keys, saved memories, schedules and usage records, is stored in
        Cloudflare Durable Objects and Cloudflare D1. Files Carl produces are kept in Cloudflare R2
        for 7 days. Slack message content isn’t stored after a task finishes.
      </p>
      <p>
        Each workspace’s data is kept separate from every other workspace. Data is encrypted in
        transit, and Slack and third-party tokens are encrypted at rest. Our logs never contain
        message text, prompts, keys or tokens. When Carl is uninstalled, that workspace’s stored
        data is deleted within 24 hours. The <a href="/privacy">privacy policy</a> has the full list
        of data and providers.
      </p>
      <p>
        Self-hosted Carl runs on your own Cloudflare account, so its data stays there. The code is
        open, so you can check all of this on <a href={REPO_URL}>GitHub</a>.
      </p>

      <h2>What Carl can and can’t do</h2>
      <ul>
        <li>Reading runs on its own. Writes to your tools wait for a yes in Slack.</li>
        <li>Deleting things or messaging outside your workspace always needs approval.</li>
        <li>
          Code changes go on Carl’s own branch as a pull request. He can never merge or push to your
          default branch.
        </li>
        <li>Per-member spend limits stop Carl when a cap is reached.</li>
      </ul>
    </DocPage>
  );
}
