import { REPO_URL } from "../site.js";
import { AddToSlack } from "./add-to-slack.js";

interface FooterGuide {
  readonly slug: string;
  readonly label: string;
}

export function SiteFooter({ guides = [] }: { readonly guides?: readonly FooterGuide[] }) {
  return (
    <footer className="footer">
      <div className="foot-inner">
        <div>
          <a className="brand" href="/">
            <img className="px" src="/assets/px/carl-open.png?v=1" alt="" width="22" height="24" />
            <span>carl</span>
          </a>
          <p className="foot-tag">
            an ai employee in your slack. the free, open-source alternative to viktor.
          </p>
        </div>
        <div className="foot-cols">
          <nav className="foot-links" aria-label="Product">
            <p className="foot-h">carl</p>
            <AddToSlack className="foot-btn">add to slack</AddToSlack>{" "}
            <a href="/#pricing">pricing</a> <a href="/#faq">faq</a>{" "}
            <a href="/#compare">carl vs viktor</a>
          </nav>
          <nav className="foot-links" aria-label="Open source">
            <p className="foot-h">open source</p>
            <a href={REPO_URL}>github</a> <a href="/start.md">self-host guide</a>{" "}
            <a href={`${REPO_URL}/blob/main/LICENSE`}>licence</a>
          </nav>
          {guides.length > 0 && (
            <nav className="foot-links" aria-label="Guides">
              <p className="foot-h">guides</p>
              {guides.map(({ slug, label }) => (
                <a key={slug} href={`/guides/${slug}`}>
                  {label}
                </a>
              ))}{" "}
              <a href="/guides">all guides</a>
            </nav>
          )}
          <nav className="foot-links" aria-label="Help and legal">
            <p className="foot-h">help</p>
            <a href="/support">support</a> <a href="/security">security</a>{" "}
            <a href="/privacy">privacy</a> <a href="/terms">terms</a>
          </nav>
        </div>
      </div>
      <p className="foot-note">
        carl is free and open source. sample threads and numbers are illustrative. viktor facts
        checked 9 december 2026.
      </p>
    </footer>
  );
}
