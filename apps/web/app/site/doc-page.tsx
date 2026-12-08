import type { ReactNode } from "react";

// Layout for the text pages: privacy, terms, security, support and not found.
export function DocPage({
  eyebrow,
  title,
  lede,
  children,
}: {
  readonly eyebrow: string;
  readonly title: string;
  readonly lede: ReactNode;
  readonly children?: ReactNode;
}) {
  return (
    <main className="doc">
      <p className="doc-eyebrow">{eyebrow}</p>
      <h1>{title}</h1>
      <p className="doc-lede">{lede}</p>
      {children}
    </main>
  );
}
