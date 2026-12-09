import { useEffect, useState } from "react";
import { z } from "zod";
import { REPO_URL } from "../site.js";

// Live numbers from GitHub for the landing page. If a request fails, that number stays hidden.
export interface RepoStats {
  readonly stars?: string | undefined;
  readonly pushed?: string | undefined;
  readonly commits?: string | undefined;
  readonly contributors?: string | undefined;
  /** Numbers whose request failed; their tiles are removed. */
  readonly dropped: readonly string[];
}

const api = REPO_URL.replace("https://github.com/", "https://api.github.com/repos/");
const fmt = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(n >= 10000 ? 0 : 1)}k` : String(n));
const ago = (iso: string) => {
  const days = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 86400000));
  return days === 0 ? "today" : days === 1 ? "yesterday" : `${String(days)} days ago`;
};
const repoSchema = z.object({ stargazers_count: z.number(), pushed_at: z.string().optional() });
const listSchema = z.array(z.unknown());
const get = (url: string) =>
  fetch(url, { headers: { Accept: "application/vnd.github+json" } }).then((response) =>
    response.ok ? response : Promise.reject(new Error(`GitHub ${String(response.status)}`)),
  );

type Listener = (stats: RepoStats) => void;
let state: RepoStats = { dropped: [] };
let started = false;
const listeners = new Set<Listener>();
function update(patch: Partial<RepoStats>) {
  state = { ...state, ...patch, dropped: [...state.dropped, ...(patch.dropped ?? [])] };
  for (const listener of listeners) listener(state);
}

function load() {
  if (started) return;
  started = true;
  get(api)
    .then(async (response) => repoSchema.parse(await response.json()))
    .then((repo) => {
      update({
        stars: repo.stargazers_count > 0 ? fmt(repo.stargazers_count) : undefined,
        pushed: repo.pushed_at ? ago(repo.pushed_at) : undefined,
      });
    })
    .catch(() => undefined);
  get(`${api}/contributors?per_page=1&anon=1`)
    .then((response) => {
      const last = /[?&]page=(\d+)>; rel="last"/.exec(response.headers.get("link") ?? "");
      return last ? Number(last[1]) : response.json().then((list) => listSchema.parse(list).length);
    })
    .then((count) => {
      update({ contributors: fmt(count) });
    })
    .catch(() => {
      update({ dropped: ["contributors"] });
    });
  const since = new Date(Date.now() - 30 * 86400000).toISOString();
  get(`${api}/commits?per_page=100&since=${since}`)
    .then(async (response) => listSchema.parse(await response.json()))
    .then((list) => {
      update({ commits: list.length >= 100 ? "100+" : String(list.length) });
    })
    .catch(() => {
      update({ dropped: ["commits"] });
    });
}

export function useRepoStats(): RepoStats {
  const [stats, setStats] = useState<RepoStats>(state);
  useEffect(() => {
    listeners.add(setStats);
    setStats(state);
    load();
    return () => void listeners.delete(setStats);
  }, []);
  return stats;
}
