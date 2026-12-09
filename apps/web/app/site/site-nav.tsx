import { useState } from "react";
import { REPO_URL } from "../site.js";
import { AddToSlack } from "./add-to-slack.js";
import { useRepoStats } from "./repo-stats.js";

const sections = [
  { href: "/#costs", label: "what a task costs" },
  { href: "/#compare", label: "vs viktor" },
  { href: "/#open", label: "built in the open" },
  { href: "/#pricing", label: "pricing" },
  { href: "/#faq", label: "faq" },
];

export function SiteNav() {
  const { stars } = useRepoStats();
  const [menuOpen, setMenuOpen] = useState(false);
  return (
    <header className="nav">
      <div className="nav-inner">
        <a className="brand" href="/" aria-label="carl home">
          <img className="px" src="/assets/px/carl-open.png" alt="" width="26" height="28" />{" "}
          <span>carl</span>
        </a>
        <nav className="nav-links" aria-label="Main">
          {sections.map(({ href, label }) => (
            <a key={href} href={href}>
              {label}
            </a>
          ))}
        </nav>
        {/* Phones hide the links above; this menu shows them instead. */}
        <details className="nav-menu" open={menuOpen}>
          <summary
            onClick={(event) => {
              event.preventDefault();
              setMenuOpen((open) => !open);
            }}
          >
            menu
          </summary>
          <nav
            aria-label="Main"
            onClick={() => {
              setMenuOpen(false);
            }}
          >
            {sections.map(({ href, label }) => (
              <a key={href} href={href}>
                {label}
              </a>
            ))}
          </nav>
        </details>
        <a className="gh-star" href={REPO_URL} aria-label="star carl on github">
          <img src="/assets/logos/github.svg" alt="" width="16" height="16" />
          <span>star</span>
          <b hidden={!stars}>{stars}</b>
        </a>{" "}
        <AddToSlack className="btn btn-dark btn-sm">add to slack</AddToSlack>
      </div>
    </header>
  );
}
