import { data } from "react-router";
import { nowContext } from "../context.js";
import { liveGuide } from "../guides/guides.server.js";
import { formatDate, guideJsonLd, modifiedDate, publishDate } from "../guides/schedule.js";
import { GuideCards, readTime } from "../site/guide-cards.js";
import guides from "../site/guides.css?url";
import { pageMeta } from "../site/head.js";
import { NotFoundPage, notFoundMeta } from "../site/not-found-page.js";
import type { Route } from "./+types/guide.js";

export const links: Route.LinksFunction = () => [{ rel: "stylesheet", href: guides }];

// A guide is served only from its publish date; before that, and for unknown slugs, it is a 404.
export function loader({ params, context }: Route.LoaderArgs) {
  const found = liveGuide(params.slug, context.get(nowContext));
  if (!found) return data({ page: null }, { status: 404 });
  const { guide, related } = found;
  return {
    page: {
      ...guide,
      published: publishDate(guide.day),
      modified: modifiedDate(guide),
      jsonLd: guideJsonLd(guide),
      related: related.map(({ slug, h1, description, words }) => ({
        slug,
        h1,
        description,
        words,
      })),
    },
  };
}

export const meta: Route.MetaFunction = ({ loaderData }) => {
  const { page } = loaderData;
  if (!page) return notFoundMeta;
  return [
    ...pageMeta({
      path: `/guides/${page.slug}`,
      title: page.title,
      description: page.description,
      ogTitle: page.h1,
      image: page.image,
      imageAlt: `${page.h1}. A guide from carl, the open source AI employee for Slack.`,
      type: "article",
    }),
    { property: "article:published_time", content: page.published },
    { property: "article:modified_time", content: page.modified },
    ...page.jsonLd.map((item) => ({ "script:ld+json": item })),
  ];
};

export default function GuidePage({ loaderData }: Route.ComponentProps) {
  const { page } = loaderData;
  if (!page) return <NotFoundPage />;
  return (
    <main className="gd">
      <nav className="crumbs" aria-label="Breadcrumb">
        <ol>
          <li>
            <a href="/">Home</a>
          </li>
          <li>
            <a href="/guides">Guides</a>
          </li>
          <li aria-current="page">{page.h1}</li>
        </ol>
      </nav>
      <article className="gd-article">
        <h1>{page.h1}</h1>
        <div className="gd-meta">
          <span className="by">
            <img className="px" src="/assets/px/carl-open.png?v=1" alt="" width="26" height="26" />
            Carl
          </span>
          <span>
            Published <time dateTime={page.published}>{formatDate(page.published)}</time>
          </span>
          <span>
            Updated <time dateTime={page.modified}>{formatDate(page.modified)}</time>
          </span>
          <span>{readTime(page.words)}</span>
        </div>
        <div className="gd-body" dangerouslySetInnerHTML={{ __html: page.html }} />
        {page.related.length > 0 && (
          <section className="gd-related" aria-labelledby="related">
            <h2 id="related">Related guides</h2>
            <GuideCards guides={page.related} />
          </section>
        )}
      </article>
      <script async src="/assets/guides-v1.js" />
    </main>
  );
}
