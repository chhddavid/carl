import { REPO_URL } from "../site.js";
import { AddToSlack } from "./add-to-slack.js";
import { useRepoStats } from "./repo-stats.js";

export function SiteNav() {
  const { stars } = useRepoStats();
  return (
    <header className="nav">
      <div className="nav-inner">
        <a className="brand" href="/" aria-label="carl home">
          <img className="px" src="/assets/px/carl-open.png" alt="" width="26" height="28" />{" "}
          <span>carl</span>
        </a>
        <nav className="nav-links" aria-label="Main">
          <a href="/#costs">what a task costs</a> <a href="/#compare">vs viktor</a>{" "}
          <a href="/#open">built in the open</a> <a href="/#pricing">pricing</a>{" "}
          <a href="/#faq">faq</a>
        </nav>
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
