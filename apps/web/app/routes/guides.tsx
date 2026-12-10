import { data } from "react-router";
import { nowContext } from "../context.js";
import { live } from "../guides/guides.server.js";
import { CLUSTERS } from "../guides/schedule.js";
import { SITE_URL } from "../site.js";
import { GuideCards } from "../site/guide-cards.js";
import guides from "../site/guides.css?url";
import { pageMeta } from "../site/head.js";
import { NotFoundPage, notFoundMeta } from "../site/not-found-page.js";
import type { Route } from "./+types/guides.js";

export const links: Route.LinksFunction = () => [{ rel: "stylesheet", href: guides }];

// The hub lists live guides by cluster. Before the first guide goes live it is a 404.
export function loader({ context }: Route.LoaderArgs) {
  const current = live(context.get(nowContext));
  if (!current.length) return data({ groups: null }, { status: 404 });
  const groups = CLUSTERS.map(({ id, label }) => ({
    id,
    label,
    guides: current
      .filter((g) => g.cluster === id)
      .map(({ slug, h1, description, words }) => ({ slug, h1, description, words })),
  })).filter((group) => group.guides.length > 0);
  return { groups };
}

const TITLE = "Slack AI agent guides | carl";
const DESCRIPTION =
  "Practical guides to AI agents in Slack: setup, integrations, pricing, self-hosting and alternatives, from carl, the open source AI employee for Slack.";

export const meta: Route.MetaFunction = ({ loaderData }) =>
  loaderData.groups
    ? [
        ...pageMeta({ path: "/guides", title: TITLE, description: DESCRIPTION }),
        {
          "script:ld+json": {
            "@context": "https://schema.org",
            "@type": "BreadcrumbList",
            itemListElement: [
              { "@type": "ListItem", position: 1, name: "Home", item: `${SITE_URL}/` },
              { "@type": "ListItem", position: 2, name: "Guides", item: `${SITE_URL}/guides` },
            ],
          },
        },
      ]
    : notFoundMeta;

export default function GuidesHub({ loaderData }: Route.ComponentProps) {
  const { groups } = loaderData;
  if (!groups) return <NotFoundPage />;
  return (
    <main className="gh">
      <nav className="crumbs" aria-label="Breadcrumb">
        <ol>
          <li>
            <a href="/">Home</a>
          </li>
          <li aria-current="page">Guides</li>
        </ol>
      </nav>
      <header className="gh-head">
        <h1>Guides</h1>
        <p className="gh-lede">
          Practical guides to AI agents in Slack: setup, integrations, pricing, self-hosting and
          alternatives.
        </p>
        {groups.length > 1 && (
          <ul className="gh-jump" aria-label="Topics">
            {groups.map((group) => (
              <li key={group.id}>
                <a href={`#${group.id}`}>{group.label}</a>
              </li>
            ))}
          </ul>
        )}
      </header>
      {groups.map((group) => (
        <section
          key={group.id}
          id={group.id}
          className="gh-group"
          aria-labelledby={`${group.id}-h`}
        >
          <h2 id={`${group.id}-h`}>{group.label}</h2>
          <GuideCards guides={group.guides} />
        </section>
      ))}
    </main>
  );
}
