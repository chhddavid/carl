interface Card {
  readonly slug: string;
  readonly h1: string;
  readonly description: string;
  readonly words: number;
}

export const readTime = (words: number) =>
  `${String(Math.max(1, Math.ceil(words / 230)))} min read`;

// Guide links as cards: the hub's sections and each guide's related guides.
export function GuideCards({ guides }: { readonly guides: readonly Card[] }) {
  return (
    <ul className="g-cards">
      {guides.map((g) => (
        <li key={g.slug}>
          <a className="g-card" href={`/guides/${g.slug}`}>
            <b>{g.h1}</b>
            <span>{g.description}</span>
            <small>{readTime(g.words)}</small>
          </a>
        </li>
      ))}
    </ul>
  );
}
