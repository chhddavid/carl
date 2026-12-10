// Vite plugin: bundles the guides in content/guides/ into the build as `virtual:carl-guides`.
// Markdown is rendered to HTML here, at build time; figures and share cards become fingerprinted
// assets, except SVG figures, which the Worker serves from its date like the page. Run `pnpm guides:sync` to refresh content/guides/ from the drafts.
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import type { Plugin } from "vite";
import { z } from "zod";
import { renderGuide } from "./render.js";

const ID = "virtual:carl-guides";
const RESOLVED = `\0${ID}`;

// content/guides/manifest.json, as scripts/sync-guides.mjs writes it.
const Manifest = z.array(
  z.object({
    slug: z.string().regex(/^[a-z0-9-]+$/),
    rank: z.number(),
    day: z.number().int().min(1).max(7),
    cluster: z.string(),
    title_tag: z.string(),
    meta_description: z.string(),
    h1: z.string(),
    primary_keyword: z.string(),
    related_slugs: z.array(z.string()),
    faq: z.array(z.object({ q: z.string(), a: z.string() })),
    updated: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  }),
);

function moduleSource(dir: string) {
  const path = join(dir, "manifest.json");
  const manifest = existsSync(path) ? Manifest.parse(JSON.parse(readFileSync(path, "utf8"))) : [];
  const slugs = new Set(manifest.map((g) => g.slug));
  const imports: string[] = [];
  const asset = (file: string) => {
    const name = `asset${String(imports.length)}`;
    imports.push(`import ${name} from ${JSON.stringify(`${file}?url`)};`);
    return name;
  };
  // SVG figures are bundled as text and served by routes/guide-figure.tsx, gated like the page.
  const figures: Record<string, Record<string, string>> = {};
  const figure = (slug: string, file: string) => {
    if (!file.endsWith(".svg")) return asset(file);
    const svg = readFileSync(file, "utf8");
    const name = basename(file);
    (figures[slug] ??= {})[name] = svg;
    const version = createHash("sha256").update(svg).digest("hex").slice(0, 10);
    return JSON.stringify(`/guides/${slug}/img/${name}?v=${version}`);
  };
  const entries = manifest.map((g) => {
    const { html, images, words } = renderGuide(
      g.slug,
      readFileSync(join(dir, `${g.slug}.md`), "utf8"),
      slugs,
    );
    const parts = html.split(/\u0000IMG(\d+)\u0000/);
    const htmlExpr = parts
      .map((part, i) =>
        i % 2 ? figure(g.slug, join(dir, images[Number(part)] ?? "")) : JSON.stringify(part),
      )
      .join(" + ");
    const fields = {
      slug: g.slug,
      rank: g.rank,
      day: g.day,
      cluster: g.cluster,
      title: g.title_tag,
      description: g.meta_description,
      h1: g.h1,
      keyword: g.primary_keyword,
      related: g.related_slugs.filter((s) => slugs.has(s)),
      faq: g.faq,
      updated: g.updated,
      words,
    };
    const json = JSON.stringify(fields);
    return `{...${json}, html: ${htmlExpr || '""'}, image: ${asset(join(dir, "og", `${g.slug}.png`))}}`;
  });
  return `${imports.join("\n")}\nexport const guides = [\n${entries.join(",\n")}\n];\nexport const figures = ${JSON.stringify(figures)};\n`;
}

export function guidesPlugin(contentDir = "content/guides"): Plugin {
  let dir = resolve(contentDir);
  return {
    name: "carl-guides",
    configResolved(config) {
      dir = resolve(config.root, contentDir);
    },
    resolveId(id) {
      return id === ID ? RESOLVED : undefined;
    },
    load(id) {
      if (id !== RESOLVED) return undefined;
      this.addWatchFile(join(dir, "manifest.json"));
      return moduleSource(dir);
    },
    hotUpdate({ file }) {
      if (!file.startsWith(dir)) return;
      const mod = this.environment.moduleGraph.getModuleById(RESOLVED);
      if (mod) this.environment.moduleGraph.invalidateModule(mod);
    },
  };
}
