#!/usr/bin/env node
// Syncs the SEO guides from the drafts folder into content/guides/ and renders their share cards.
//
//   pnpm --filter @carl/web guides:sync [--from <drafts-v2 folder>] [--shortlist <shortlist.md>]
//
// Reads <from>/manifest.json, <from>/<slug>.md and <from>/img/<slug>/*. Until the final manifest
// exists, it builds one from the shortlist order and each draft's front matter. Re-run it whenever
// the drafts change: unchanged guides keep their "updated" date, changed ones get today's.
// Exits non-zero if any guide still contains wording the site must not use.
import { Resvg } from "@resvg/resvg-js";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import satori from "satori";

const web = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const out = join(web, "content/guides");
const DEFAULT_FROM = "/Volumes/MiniSSD/home/claude-work/codex-money/job-233/drafts-v2";

const args = process.argv.slice(2);
const flag = (name, fallback) => {
  const at = args.indexOf(name);
  return at === -1 ? fallback : args[at + 1];
};
const from = resolve(flag("--from", DEFAULT_FROM));
const shortlistPath = resolve(flag("--shortlist", join(from, "../shortlist.md")));
const today = new Date().toISOString().slice(0, 10);

const CLUSTERS = [
  "slack-ai-agent",
  "alternatives",
  "integrations",
  "how-to",
  "pricing",
  "self-host",
];

// Wording the site never uses. The fixes cover the phrasings the drafts have used so far; anything
// else is reported and fails the sync so a person rewrites it.
const BANNED = /pre-?release|\bbeta\b|\bFSL\b/i;
const FIXES = [
  [/\s*It is in pre-release\./g, ""],
  [/ is in pre-release and /g, " "],
  [/ is in pre-release, with /g, " has "],
  [/ in pre-release(?=[.,;])/g, ""],
  [/\bpre-release /gi, ""],
  [/\bbeta test build\b/g, "test build"],
];

function frontMatter(md) {
  const match = /^---\n([\s\S]*?)\n---\n/.exec(md);
  const data = {};
  if (match) {
    for (const line of match[1].split("\n")) {
      const kv = /^([\w-]+):\s*"?(.*?)"?\s*$/.exec(line);
      if (kv) data[kv[1]] = kv[2].replace(/\\"/g, '"');
    }
  }
  return { data, body: match ? md.slice(match[0].length) : md };
}

function shortlistOrder() {
  if (!existsSync(shortlistPath)) return [];
  const text = readFileSync(shortlistPath, "utf8");
  const shortlisted = text.split(/^## Use the shortlist/m)[0];
  return [...shortlisted.matchAll(/\]\(drafts\/([\w-]+)\.md\)/g)].map((m) => m[1]);
}

function guessCluster(slug) {
  if (/alternative|-vs-/.test(slug)) return "alternatives";
  if (/pricing|credits/.test(slug)) return "pricing";
  if (/self-hosted|bot-token|app-manifest|permissions|not-responding/.test(slug))
    return "self-host";
  if (/-integration|webhook|mcp-server/.test(slug)) return "integrations";
  if (/slack-ai-agent|claude-slack-bot|coding-agent|slack-ai-api|mcp-bot/.test(slug))
    return "slack-ai-agent";
  return "how-to";
}

// Day 1: the first 10 of the shortlist. Days 2-7: about 6 a day, in shortlist order.
const guessDay = (rank) => (rank <= 10 ? 1 : Math.min(7, 2 + Math.floor((rank - 11) / 6)));

const plain = (md) =>
  md
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    // Source links after a sentence are citations, not part of the answer.
    .replace(/([.!?)"”])(?:\s*(?:·\s*)?\[[^\]]+\]\(https?:[^)]*\))+/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/[*_`]/g, "")
    .replace(/\s*·\s*/g, " ")
    .replace(/\s+/g, " ")
    .trim();

function faqFromMarkdown(body) {
  const section = /^## (?:FAQ|Frequently asked questions)\s*$([\s\S]*?)(?=^## |(?![\s\S]))/im.exec(
    body,
  );
  if (!section) return [];
  return section[1]
    .split(/^### /m)
    .slice(1)
    .map((block) => {
      const [q, ...rest] = block.split("\n");
      return { q: plain(q), a: plain(rest.join("\n")) };
    })
    .filter((item) => item.q && item.a);
}

const list = (value) => (Array.isArray(value) ? value : []);
const text = (value) => (typeof value === "string" ? value.trim() : "");

function normalizeFaq(value) {
  return list(value)
    .map((item) => ({
      q: plain(text(item.q ?? item.question)),
      a: plain(text(item.a ?? item.answer)),
    }))
    .filter((item) => item.q && item.a);
}

function readManifest() {
  const path = join(from, "manifest.json");
  if (!existsSync(path)) return undefined;
  const raw = JSON.parse(readFileSync(path, "utf8"));
  return Array.isArray(raw) ? raw : list(raw.guides ?? raw.pages);
}

function hash(...parts) {
  const h = createHash("sha256");
  for (const part of parts) h.update(part);
  return h.digest("hex").slice(0, 16);
}

function sanitize(md) {
  return FIXES.reduce((value, [pattern, replacement]) => value.replace(pattern, replacement), md);
}

// Links between guides point at /guides/<slug>, whatever form the draft used.
function rewriteLinks(md, slugs) {
  return md.replace(
    /\]\((?:\/guides\/|\/|\.\/|drafts\/)?([\w-]+)(?:\.md)?(#[\w-]*)?\)/g,
    (all, slug, anchor = "") => (slugs.has(slug) ? `](/guides/${slug}${anchor})` : all),
  );
}

// ---- share card -------------------------------------------------------------------------------
const require = createRequire(import.meta.url);
const font = (file) => readFileSync(require.resolve(file));
const fonts = [
  {
    name: "Hanken Grotesk",
    weight: 500,
    data: font("@fontsource/hanken-grotesk/files/hanken-grotesk-latin-500-normal.woff"),
  },
  {
    name: "Hanken Grotesk",
    weight: 700,
    data: font("@fontsource/hanken-grotesk/files/hanken-grotesk-latin-700-normal.woff"),
  },
  {
    name: "JetBrains Mono",
    weight: 500,
    data: font("@fontsource/jetbrains-mono/files/jetbrains-mono-latin-500-normal.woff"),
  },
];
const dataUri = (path, type) => `data:${type};base64,${readFileSync(path).toString("base64")}`;
const sky = dataUri(join(web, "public/og.png"), "image/png");
const mark = dataUri(join(web, "public/assets/px/carl-open.png"), "image/png");

const el = (type, style, children) => ({ type, props: { style, children } });
const CLUSTER_CHIP = {
  "slack-ai-agent": "slack ai agent",
  alternatives: "alternatives",
  integrations: "integrations",
  "how-to": "how-to",
  pricing: "pricing",
  "self-host": "self-host",
};

async function shareCard(title, cluster) {
  const size = title.length > 70 ? 46 : title.length > 46 ? 52 : 60;
  const chip = (label) =>
    el(
      "div",
      {
        display: "flex",
        padding: "10px 16px",
        borderRadius: 10,
        background: "#f3f3f1",
        fontFamily: "JetBrains Mono",
        fontSize: 20,
        color: "#131316",
      },
      label,
    );
  const card = el(
    "div",
    {
      position: "absolute",
      left: 70,
      top: 64,
      width: 760,
      height: 430,
      display: "flex",
      flexDirection: "column",
      boxSizing: "border-box",
      padding: "50px 56px",
      borderRadius: 28,
      background: "#ffffff",
      boxShadow: "0 18px 40px rgba(20, 40, 80, 0.18)",
    },
    [
      el("div", { display: "flex", alignItems: "center", gap: 14 }, [
        {
          type: "img",
          props: { src: mark, width: 40, height: 43, style: { imageRendering: "pixelated" } },
        },
        el(
          "div",
          { fontFamily: "Hanken Grotesk", fontWeight: 700, fontSize: 30, color: "#131316" },
          "carl",
        ),
        el(
          "div",
          { fontFamily: "Hanken Grotesk", fontWeight: 500, fontSize: 26, color: "#6b6b75" },
          "/ guides",
        ),
      ]),
      el(
        "div",
        {
          display: "flex",
          flexGrow: 1,
          alignItems: "center",
          fontFamily: "Hanken Grotesk",
          fontWeight: 700,
          fontSize: size,
          lineHeight: 1.08,
          letterSpacing: "-0.035em",
          color: "#131316",
        },
        title,
      ),
      el("div", { display: "flex", gap: 10 }, [
        chip(CLUSTER_CHIP[cluster] ?? "guide"),
        chip("open source"),
      ]),
    ],
  );
  const svg = await satori(
    el("div", { display: "flex", width: 1200, height: 630, position: "relative" }, [
      { type: "img", props: { src: sky, width: 1200, height: 630 } },
      card,
    ]),
    { width: 1200, height: 630, fonts },
  );
  return new Resvg(svg, { fitTo: { mode: "width", value: 1200 } }).render().asPng();
}

// ---- sync -------------------------------------------------------------------------------------
async function main() {
  if (!existsSync(from)) throw new Error(`Drafts folder not found: ${from}`);
  const drafts = new Set(
    readdirSync(from)
      .filter((f) => f.endsWith(".md") && !/^(README|RESULT|NOTES)/i.test(f))
      .map((f) => f.slice(0, -3)),
  );
  const order = shortlistOrder();
  const manifest = readManifest();
  const previous = existsSync(join(out, "manifest.json"))
    ? JSON.parse(readFileSync(join(out, "manifest.json"), "utf8"))
    : [];
  const before = new Map(previous.map((g) => [g.slug, g]));

  const rank = (slug) => {
    const at = order.indexOf(slug);
    return at === -1 ? order.length + 1 : at + 1;
  };
  // A manifest entry may name its draft file; the slug is the URL.
  const stem = (entry) => (text(entry.file) || `${entry.slug}.md`).replace(/\.md$/, "");
  const entries = (manifest ?? [...drafts].map((slug) => ({ slug })))
    .filter((entry) => {
      if (drafts.has(stem(entry))) return true;
      console.warn(`skip ${entry.slug}: no ${stem(entry)}.md yet`);
      return false;
    })
    .sort((a, b) => rank(a.slug) - rank(b.slug) || a.slug.localeCompare(b.slug));
  const slugs = new Set(entries.map((e) => e.slug));

  mkdirSync(join(out, "img"), { recursive: true });
  mkdirSync(join(out, "og"), { recursive: true });
  const problems = [];
  const guides = [];
  for (const entry of entries) {
    const { slug } = entry;
    const file = stem(entry);
    const source = readFileSync(join(from, `${file}.md`), "utf8").replaceAll(
      `](img/${file}/`,
      `](img/${slug}/`,
    );
    const { data, body } = frontMatter(source);
    const md = rewriteLinks(sanitize(body), slugs).trim() + "\n";
    const h1 = text(entry.h1) || /^# (.+)$/m.exec(md)?.[1]?.trim() || slug;
    const faq = normalizeFaq(entry.faq);
    const day = Number(entry.day);
    const guide = {
      slug,
      rank: rank(slug),
      day: Number.isInteger(day) && day >= 1 && day <= 7 ? day : guessDay(rank(slug)),
      cluster: CLUSTERS.includes(entry.cluster) ? entry.cluster : guessCluster(slug),
      title_tag: sanitize(text(entry.title_tag) || text(data.title) || `${h1} | Carl`),
      meta_description: sanitize(text(entry.meta_description) || text(data.meta_description)),
      h1: sanitize(h1),
      primary_keyword: text(entry.primary_keyword) || text(data.target_keyword) || slug,
      related_slugs: list(entry.related_slugs).filter((s) => s !== slug),
      faq: faq.length ? faq : faqFromMarkdown(md),
    };
    if (entry.cluster && !CLUSTERS.includes(entry.cluster))
      console.warn(`${slug}: unknown cluster "${entry.cluster}", using ${guide.cluster}`);

    // Figures
    const imgFrom = existsSync(join(from, "img", slug))
      ? join(from, "img", slug)
      : join(from, "img", file);
    const imgTo = join(out, "img", slug);
    rmSync(imgTo, { recursive: true, force: true });
    const images = existsSync(imgFrom)
      ? readdirSync(imgFrom).filter((f) => !f.startsWith("."))
      : [];
    if (images.length) mkdirSync(imgTo, { recursive: true });
    const imageBytes = images.map((f) => {
      const bytes = readFileSync(join(imgFrom, f));
      writeFileSync(join(imgTo, f), bytes);
      return bytes;
    });
    for (const [, ref] of md.matchAll(/!\[[^\]]*\]\(([^)]+)\)/g)) {
      if (!/^https?:/.test(ref) && !existsSync(join(out, ref)))
        problems.push(`${slug}: missing figure ${ref}`);
    }

    writeFileSync(join(out, `${slug}.md`), md);
    const contentHash = hash(md, JSON.stringify(guide), ...imageBytes);
    const old = before.get(slug);
    guide.updated = old && old.hash === contentHash ? old.updated : today;
    guide.hash = contentHash;

    const cardHash = hash(
      guide.h1,
      guide.cluster,
      readFileSync(join(web, "scripts/sync-guides.mjs")),
    );
    const cardPath = join(out, "og", `${slug}.png`);
    if (!old || old.card !== cardHash || !existsSync(cardPath)) {
      writeFileSync(cardPath, await shareCard(guide.h1, guide.cluster));
    }
    guide.card = cardHash;

    const strings = [
      md,
      guide.title_tag,
      guide.meta_description,
      guide.h1,
      JSON.stringify(guide.faq),
    ];
    for (const value of strings) {
      const hit = BANNED.exec(value);
      if (hit) {
        const at = value.indexOf(hit[0]);
        problems.push(`${slug}: banned wording "${value.slice(Math.max(0, at - 50), at + 30)}"`);
      }
    }
    if (!guide.meta_description) problems.push(`${slug}: no meta description`);
    guides.push(guide);
  }

  // Remove guides that left the drafts folder.
  for (const old of previous) {
    if (slugs.has(old.slug)) continue;
    rmSync(join(out, `${old.slug}.md`), { force: true });
    rmSync(join(out, "img", old.slug), { recursive: true, force: true });
    rmSync(join(out, "og", `${old.slug}.png`), { force: true });
  }

  writeFileSync(join(out, "manifest.json"), JSON.stringify(guides, null, 2) + "\n");
  const perDay = guides.reduce((acc, g) => ({ ...acc, [g.day]: (acc[g.day] ?? 0) + 1 }), {});
  console.log(
    `${guides.length} guides synced from ${manifest ? "manifest.json" : "front matter + shortlist"}. Per day: ${JSON.stringify(perDay)}`,
  );
  if (problems.length) {
    console.error(problems.join("\n"));
    process.exitCode = 1;
  }
}

await main();
