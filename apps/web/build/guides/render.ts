// Renders a guide's Markdown to the HTML the guide page serves. Runs at build time (Vite plugin),
// so readers and crawlers get finished HTML with no client script. Ported from the approved
// drafts viewer: Slack examples become Slack frames, templates become cards, trailing links become
// small citations, wide tables become cards on phones and the FAQ gets its own block.
import { parseHTML } from "linkedom";
import { Marked } from "marked";

// The slice of the DOM API used below, as linkedom implements it. Typed here because the web
// app's TypeScript config uses Workers types, not the browser DOM.
interface DomNode {
  readonly nodeType: number;
  readonly nodeValue: string | null;
  textContent: string | null;
  readonly childNodes: Iterable<DomNode> & { readonly length: number };
  readonly parentElement: DomEl | null;
  readonly ownerDocument: Doc;
  replaceWith(...nodes: DomNode[]): void;
}
interface DomEl extends DomNode {
  readonly tagName: string;
  readonly children: Iterable<DomEl> & { readonly length: number };
  readonly firstElementChild: DomEl | null;
  readonly nextElementSibling: DomEl | null;
  readonly previousElementSibling: DomEl | null;
  readonly classList: {
    add(name: string): void;
    remove(...names: string[]): void;
    contains(name: string): boolean;
  };
  className: string;
  innerHTML: string;
  readonly outerHTML: string;
  getAttribute(name: string): string | null;
  setAttribute(name: string, value: string): void;
  querySelector(selector: string): DomEl | null;
  querySelectorAll(selector: string): Iterable<DomEl>;
  closest(selector: string): DomEl | null;
  after(...nodes: DomNode[]): void;
  appendChild(node: DomNode): void;
  insertAdjacentHTML(position: "beforeend", html: string): void;
  remove(): void;
}
interface Doc {
  querySelector(selector: string): DomEl | null;
  createElement(tag: string): DomEl;
  createTextNode(text: string): DomNode;
}

const parse: (html: string) => { readonly document: Doc } = parseHTML;
const isElement = (node: DomNode): node is DomEl => node.nodeType === 1;

interface RenderedGuide {
  /** HTML with figure sources replaced by IMAGE_TOKEN(index). */
  readonly html: string;
  /** Figure paths relative to the content folder, in token order. */
  readonly images: readonly string[];
  readonly words: number;
}

const imageToken = (index: number) => `\u0000IMG${String(index)}\u0000`;

const CARL_IMG = "/assets/px/carl-open.png?v=1";
const COLOR_COUNT = 7;
const SHARED_CLASSES = new Set(["slack", "msg", "av", "who", "bar", "faq", "copy"]);
const ME = "Jordan Lee";
const CHANNELS: readonly (readonly [RegExp, string])[] = [
  [/incident|sentry/, "incidents"],
  [/support|zendesk|escalation/, "support"],
  [/sales|hubspot|handoff/, "sales-cs"],
  [/standup/, "standup"],
  [/investor/, "founders"],
  [/stripe/, "billing"],
  [
    /triage|bug|github|coding|cursor|codex|linear|jira|app-manifest|webhook|token|api|mcp|not-responding/,
    "eng",
  ],
  [/reminder|workflow/, "ops"],
  [/notion|drive|glean|dust/, "team"],
  [/./, "general"],
];

// Carl replies, built only from the page sentence that states what a good answer contains.
const CARL_REPLIES: Record<string, readonly [RegExp, string]> = {
  "slack-ai-agent": [
    /^The target is CSV approved/,
    "<p><b>Decision:</b> CSV approved.<br><b>Next action:</b> Maya owns the migration checklist.<br><b>Unknown:</b> the checklist due date. The launch date is unconfirmed.</p>",
  ],
  "viktor-alternatives": [
    /^A usable answer says QA passed Test 42/,
    "<p><b>Verified:</b> QA passed Test 42.<br><b>Next task:</b> the screenshot. Owner: not assigned.<br><b>Open decision:</b> Friday at 14:00 is proposed, not approved.</p>",
  ],
};

const ICON = (d: string) =>
  `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const RAIL =
  '<div class="rail" aria-hidden="true"><span class="ws">A</span><span class="on">' +
  ICON('<path d="M3.5 9 10 3.5 16.5 9v7a1 1 0 0 1-1 1h-3.5v-5h-4v5H4.5a1 1 0 0 1-1-1z"/>') +
  "</span><span>" +
  ICON(
    '<path d="M4 4.5h12a1 1 0 0 1 1 1v7a1 1 0 0 1-1 1H9l-4 3v-3H4a1 1 0 0 1-1-1v-7a1 1 0 0 1 1-1z"/>',
  ) +
  "</span><span>" +
  ICON(
    '<path d="M10 3a4.5 4.5 0 0 0-4.5 4.5v3L4 13.5h12l-1.5-3v-3A4.5 4.5 0 0 0 10 3zM8.2 16a1.9 1.9 0 0 0 3.6 0"/>',
  ) +
  "</span></div>";
const CHEVRON =
  '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 8l5 5 5-5"/></svg>';

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const PLACEHOLDER = /(\[[^\]\n]{2,90}\]|&lt;[^&\n]{2,70}?&gt;|\{[^}\n]{2,70}\})/g;

function deco(h: string) {
  return h
    .split(/(https?:\/\/[^\s]+?(?=[.,)]?(?:\s|$)))/)
    .map((x, i) =>
      i % 2
        ? `<span class="slink">${x}</span>`
        : x
            .replace(PLACEHOLDER, '<span class="ph">$1</span>')
            .replace(/(^|[\s(])@([A-Za-z][\w-]*)/g, '$1<span class="mention">@$2</span>'),
    )
    .join("");
}

const LABEL = /^([A-Z][A-Za-z0-9 '/-]{0,32}):\s+(.*)$/;
const isTemplate = (t: string) =>
  t.split("\n").filter((x) => LABEL.test(x)).length >= 2 && /\[[^\]]+\]|<[^>]+>|\{[^}]+\}/.test(t);

type Row = { gap: true } | { k: string; v: string } | { q: string };

function template(t: string) {
  const rows: Row[] = [];
  for (const x of t.split("\n")) {
    if (!x.trim()) {
      rows.push({ gap: true });
      continue;
    }
    const m = LABEL.exec(x);
    const last = rows.at(-1);
    if (m) rows.push({ k: m[1] ?? "", v: m[2] ?? "" });
    else if (last && "k" in last && (/^[a-z]/.test(x.trim()) || !/[.!?\]]$/.test(last.v.trim())))
      last.v += ` ${x.trim()}`;
    else rows.push({ q: x });
  }
  const fmt = (v: string) =>
    deco(esc(v)).replace(
      /\| ([A-Z][A-Za-z ]{1,30}):/g,
      '<span class="sep">|</span> <span class="lbl">$1:</span>',
    );
  return (
    "<dl>" +
    rows
      .map((r) =>
        "gap" in r
          ? '<div class="gap"></div>'
          : "q" in r
            ? `<div class="row q"><dd>${fmt(r.q)}</dd></div>`
            : `<div class="row"><dt>${esc(r.k)}</dt><dd>${fmt(r.v)}</dd></div>`,
      )
      .join("") +
    "</dl>"
  );
}

function prose(t: string) {
  return t
    .trim()
    .split(/\n\s*\n/)
    .map((par) => {
      const ls = par.split("\n");
      let out = esc(ls[0] ?? "");
      for (let i = 1; i < ls.length; i++) {
        const prev = (ls[i - 1] ?? "").trim();
        const cur = (ls[i] ?? "").trim();
        out += /[.!?:]$/.test(prev) && /^[A-Z@<[]/.test(cur) ? "<br>" : " ";
        out += esc(cur);
      }
      return `<p>${deco(out)}</p>`;
    })
    .join("");
}

function replyBody(t: string) {
  return t
    .trim()
    .split(/\n\s*\n/)
    .map((par) => {
      const ls = par.split("\n");
      return (
        "<p>" +
        ls
          .map((x, i) => {
            const e = deco(esc(x));
            return i === 0 && ls.length > 1 && x.split(" ").length <= 5 && !/[.:!?|]/.test(x)
              ? `<span class="hd">${e}</span>`
              : e + (i < ls.length - 1 ? "<br>" : "");
          })
          .join("") +
        "</p>"
      );
    })
    .join("");
}

const copyBar = (label: string, text: string) =>
  `<div class="bar"><span>${esc(label)}</span><button type="button" class="copy" data-copy="${esc(text)}" hidden>Copy</button></div>`;

class SlackFrames {
  private clock = 1;
  constructor(private readonly channel: string) {}

  tick() {
    this.clock += 1 + (this.clock % 3);
    const h = 9 + Math.floor(this.clock / 60);
    const m = this.clock % 60;
    return `${String(h)}:${String(m).padStart(2, "0")} AM`;
  }

  resetClock() {
    this.clock = 1;
  }

  tile(raw: string, cls: string) {
    const name = raw === "You" ? ME : raw;
    if (name === "Carl") return `<span class="${cls} carl"><img src="${CARL_IMG}" alt=""></span>`;
    let c = 0;
    for (const ch of name) c = (c * 31 + ch.charCodeAt(0)) % 997;
    const initials = name
      .split(/\s+/)
      .map((w) => w[0])
      .join("")
      .slice(0, 2)
      .toUpperCase();
    return `<span class="${cls} c${String(c % COLOR_COUNT)}">${esc(initials)}</span>`;
  }

  msg(raw: string, body: string, extra = "") {
    const name = raw === "You" ? ME : raw;
    return (
      `<div class="msg${extra}" data-who="${esc(name)}">${this.tile(raw, "av")}<div><div class="who"><b>${esc(name)}</b>` +
      (name === "Carl" ? '<span class="app">App</span>' : "") +
      `<time>${this.tick()}</time></div><div class="bd">${body}</div></div></div>`
    );
  }

  header(thread: boolean) {
    return thread
      ? `<div class="hdr"><b>Thread</b><small># ${this.channel}</small><span class="x" aria-hidden="true">&times;</span></div>`
      : `<div class="hdr"><b><span class="hash">#</span>${this.channel}${CHEVRON}</b><span class="pile"><i></i>${String(8 + (this.channel.length % 7))}</span></div>`;
  }

  frame(kind: "thread" | "request" | "reply", inner: string) {
    const thread = kind === "thread";
    return (
      `<div class="slack ${kind}" role="figure" aria-label="Example Slack ${thread ? "thread" : "message"}">${RAIL}<div class="win">` +
      this.header(thread) +
      `<div class="msgs">${thread ? "" : '<div class="day"><span>Today</span></div>'}${inner}</div></div></div>`
    );
  }
}

const replies = (n: number) => `${String(n)}${n === 1 ? " reply" : " replies"}`;

function slugify(text: string) {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

/** Renders one guide. `knownSlugs` are the guides in the manifest; links to others are unwrapped. */
export function renderGuide(slug: string, markdown: string, knownSlugs: ReadonlySet<string>) {
  const body = markdown.replace(/^---\n[\s\S]*?\n---\n/, "").replace(/^\s*# .+\n/, "");
  const words = body.split(/\s+/).filter(Boolean).length;
  const marked = new Marked({ gfm: true });
  const raw = marked.parse(body, { async: false });
  const { document } = parse(`<!doctype html><html><body><article>${raw}</article></body></html>`);
  const a = document.querySelector("article");
  if (!a) throw new Error(`Could not render ${slug}`);
  const channel = CHANNELS.find(([r]) => r.test(slug))?.[1] ?? "general";
  const s = new SlackFrames(channel);
  const fragment = (html: string) => {
    const box = document.createElement("div");
    box.innerHTML = html;
    const el = box.firstElementChild;
    if (!el) throw new Error(`Empty fragment in ${slug}`);
    return el;
  };
  const topLevel = (tag: string) =>
    [...a.children].filter((el) => el.tagName === tag.toUpperCase());

  // Code blocks: Slack examples, templates or copyable code.
  for (const pre of [...a.querySelectorAll("pre")]) {
    const code = pre.querySelector("code");
    const t = (code?.textContent ?? pre.textContent ?? "").replace(/\n$/, "");
    const lang = (
      /language-(\w+)/.exec(code?.getAttribute("class") ?? "")?.[1] ?? ""
    ).toLowerCase();
    const pt = pre.previousElementSibling?.textContent ?? "";
    const first = t.trim().split("\n")[0] ?? "";
    const lines = t
      .trim()
      .split("\n")
      .filter((x) => x.trim());
    let node: DomEl | undefined;
    const isCode =
      /^(sh|bash|json|python|yaml|yml|js|ts|html)$/.test(lang) || first.startsWith("/");
    if (!isCode) {
      if (
        /(response|reply|answer) (would|should|could|might) look|acceptable (response|reply)|good (response|reply) (looks|would)|Carl (replies|answers|responds)/i.test(
          pt,
        )
      ) {
        node = fragment(s.frame("reply", s.msg("Carl", replyBody(t))));
      } else if (
        lines.length >= 2 &&
        lines.every((x) => /^[A-Z][A-Za-z]{1,14}: \S/.test(x)) &&
        !/[[<{]/.test(t)
      ) {
        node = fragment(
          s.frame(
            "thread",
            lines
              .map((x, i) => {
                const m = /^([A-Za-z]+): (.*)$/.exec(x);
                return (
                  (i === 1 ? `<div class="reps">${replies(lines.length - 1)}</div>` : "") +
                  s.msg(m?.[1] ?? "", `<p>${deco(esc(m?.[2] ?? ""))}</p>`)
                );
              })
              .join(""),
          ),
        );
      } else if (/^@\w/.test(first)) {
        node = fragment(s.frame("request", s.msg("You", prose(t))));
      } else if (isTemplate(t)) {
        node = fragment(`<div class="tpl">${copyBar("Template", t)}${template(t)}</div>`);
      } else if (/\b(prompt|paste|ask it|tag each|tag the)\b/i.test(pt)) {
        node = fragment(s.frame("request", s.msg("You", prose(t))));
      }
    }
    if (!node) {
      const label =
        lang && lang !== "text" ? lang : first.startsWith("/") ? "Slack command" : "Text";
      node = fragment(
        `<div class="code">${copyBar(label, t)}<pre><code>${esc(t)}</code></pre></div>`,
      );
    }
    pre.replaceWith(node);
  }

  // Bullet lists of quoted teammate lines become a Slack thread.
  for (const list of topLevel("ul")) {
    const items = [...list.children];
    if (
      items.length < 2 ||
      !items.every((x) => /^[A-Z][A-Za-z]{1,14}:\s*[“"]/.test((x.textContent ?? "").trim()))
    )
      continue;
    const inner = items
      .map((x, i) => {
        const t = (x.textContent ?? "").trim();
        const k = t.indexOf(":");
        const said = t
          .slice(k + 1)
          .trim()
          .replace(/^[“"]|[”"]$/g, "");
        return (
          (i === 1 ? `<div class="reps">${replies(items.length - 1)}</div>` : "") +
          s.msg(t.slice(0, k), `<p>${deco(esc(said))}</p>`)
        );
      })
      .join("");
    list.replaceWith(fragment(s.frame("thread", inner)));
  }

  // Blockquotes: callouts, or messages someone sends in Slack.
  for (const q of [...a.querySelectorAll("blockquote")]) {
    const tx = (q.textContent ?? "").trim();
    if (/^(note|tip|warning|important|caution|heads up)\b/i.test(tx)) {
      const warn = /^(warning|caution|important)/i.test(tx) ? " warn" : "";
      q.replaceWith(fragment(`<div class="callout${warn}">${q.innerHTML}</div>`));
      continue;
    }
    decorateText(q);
    q.replaceWith(fragment(s.frame("request", s.msg("You", q.innerHTML))));
  }

  // A request right after a thread becomes a reply in that thread.
  for (const th of [...a.querySelectorAll(".slack.thread")]) {
    const next = th.nextElementSibling;
    if (!next?.classList.contains("request")) continue;
    const msgs = th.querySelector(".msgs");
    const reply = next.querySelector(".msg");
    if (!msgs || !reply) continue;
    const reps = msgs.querySelector(".reps");
    if (!reps) msgs.insertAdjacentHTML("beforeend", `<div class="reps">${replies(1)}</div>`);
    else reps.textContent = replies(Number.parseInt(reps.textContent ?? "0", 10) + 1);
    msgs.appendChild(reply);
    next.remove();
  }

  // Callouts for caveat paragraphs.
  for (const p of topLevel("p")) {
    const tx = (p.textContent ?? "").trim();
    if (
      /^(\*\*)?(note|tip|warning|important|caution|heads up)\b[:.]?/i.test(tx) ||
      (/^These are (proposed|suggested)/.test(tx) && tx.length < 260)
    ) {
      const warn = /^(warning|caution|important)/i.test(tx) ? " warn" : "";
      p.replaceWith(fragment(`<div class="callout${warn}">${p.outerHTML}</div>`));
    }
  }

  // Source links: external links trailing a sentence become small citations.
  for (const el of [...a.querySelectorAll("p,li,td")]) {
    const kids = [...el.childNodes];
    const got: DomEl[] = [];
    let i = kids.length - 1;
    for (; i >= 0; i--) {
      const n = kids[i];
      if (n?.nodeType === 3 && /^[\s·|,]*$/.test(n.nodeValue ?? "")) continue;
      if (n && isElement(n) && n.tagName === "A" && /^https?:/.test(n.getAttribute("href") ?? "")) {
        got.push(n);
        continue;
      }
      break;
    }
    if (!got.length) continue;
    const before = i >= 0 ? kids[i] : null;
    const okBefore =
      !before ||
      (before.nodeType === 3
        ? /[.!?:)"”]\s*$/.test(before.nodeValue ?? "")
        : /^(STRONG|EM|CODE|BR)$/.test(isElement(before) ? before.tagName : ""));
    if (!okBefore) continue;
    for (const link of got) {
      link.classList.add("src");
      link.setAttribute("rel", "noopener");
    }
    for (const n of kids.slice(i + 1)) {
      if (n.nodeType === 3 && (n.nodeValue ?? "").includes("·")) {
        const sep = document.createElement("span");
        sep.className = "sep";
        sep.textContent = "·";
        n.replaceWith(document.createTextNode(" "), sep, document.createTextNode(" "));
      }
    }
  }

  // Tables: scrollable, and cards on phones when they have 3 or more columns.
  for (const t of [...a.querySelectorAll("table")]) {
    const heads = [...t.querySelectorAll("thead th")].map((x) => (x.textContent ?? "").trim());
    for (const row of [...t.querySelectorAll("tbody tr")]) {
      [...row.children].forEach((cell, j) => {
        cell.setAttribute("data-label", heads[j] ?? "");
      });
    }
    t.replaceWith(
      fragment(
        `<div class="tw${heads.length >= 3 ? " stack" : ""}" tabindex="0">${t.outerHTML}</div>`,
      ),
    );
  }

  // FAQ block.
  for (const h of topLevel("h2")) {
    if (!/^(faq|frequently asked)/i.test((h.textContent ?? "").trim())) continue;
    const box = document.createElement("div");
    box.className = "faq";
    let n = h.nextElementSibling;
    let answer: DomEl | undefined;
    while (n && n.tagName !== "H2") {
      const next = n.nextElementSibling;
      if (n.tagName === "H3") {
        const qa = document.createElement("div");
        qa.className = "qa";
        answer = document.createElement("div");
        answer.className = "a";
        qa.appendChild(n);
        qa.appendChild(answer);
        box.appendChild(qa);
      } else if (answer) answer.appendChild(n);
      n = next;
    }
    if (box.children.length) h.after(box);
  }

  // Heading anchors.
  for (const h of topLevel("h2")) h.setAttribute("id", slugify(h.textContent ?? ""));

  // Carl's reply under the request it answers.
  const reply = CARL_REPLIES[slug];
  if (reply) {
    for (const frame of [...a.querySelectorAll(".slack")]) {
      let next = frame.nextElementSibling;
      // Skip a figure between the request and the sentence that describes the answer.
      while (
        next?.tagName === "P" &&
        next.children.length === 1 &&
        next.firstElementChild?.tagName === "IMG"
      )
        next = next.nextElementSibling;
      if (!next || !reply[0].test((next.textContent ?? "").trim()) || frame.querySelector(".plus1"))
        continue;
      frame.classList.remove("request", "reply");
      frame.classList.add("thread");
      frame.querySelector(".hdr")?.replaceWith(fragment(s.header(true)));
      frame.querySelector(".day")?.remove();
      const msgs = frame.querySelector(".msgs");
      if (!msgs) continue;
      if (!msgs.querySelector(".reps"))
        msgs.querySelector(".msg")?.after(fragment('<div class="reps"></div>'));
      const reps = msgs.querySelector(".reps");
      if (reps) reps.textContent = replies([...msgs.querySelectorAll(".msg")].length);
      msgs.insertAdjacentHTML("beforeend", s.msg("Carl", reply[1], " plus1"));
    }
  }

  // Message times, consecutive messages from one person, and the people pile.
  s.resetClock();
  for (const t of [...a.querySelectorAll(".who time")]) t.textContent = s.tick();
  for (const msgs of [...a.querySelectorAll(".slack .msgs")]) {
    let prev: DomEl | null = null;
    for (const n of [...msgs.children]) {
      if (!n.classList.contains("msg")) {
        prev = null;
        continue;
      }
      if (prev?.getAttribute("data-who") === n.getAttribute("data-who")) n.classList.add("cont");
      prev = n;
    }
  }
  for (const pile of [...a.querySelectorAll(".slack .pile i")]) {
    const frame = pile.closest(".slack");
    const who = [
      ...new Set(
        [...(frame?.querySelectorAll(".msg") ?? [])].map((x) => x.getAttribute("data-who") ?? ""),
      ),
    ];
    const people = ["Carl", ...who.filter((w) => w !== "Carl"), "Priya Shah", "Tom Becker"]
      .filter((v, k, all) => v && all.indexOf(v) === k)
      .slice(0, 3);
    pile.innerHTML = people.map((w) => s.tile(w, "pt")).join("");
  }

  // Lead paragraph.
  const first = a.firstElementChild;
  if (first?.tagName === "P") first.classList.add("lead");

  // Prefix the class names the landing page already uses, so its styles stay out of guides.
  for (const el of [...a.querySelectorAll("[class]")]) {
    const names = (el.getAttribute("class") ?? "").split(/\s+/).filter(Boolean);
    el.setAttribute("class", names.map((c) => (SHARED_CLASSES.has(c) ? `g-${c}` : c)).join(" "));
  }

  // Figures: collect sources so the build can fingerprint them; lazy-load below the fold.
  const images: string[] = [];
  for (const img of [...a.querySelectorAll("img")]) {
    const src = img.getAttribute("src") ?? "";
    if (/^(https?:|\/)/.test(src)) continue;
    img.setAttribute("src", imageToken(images.length));
    img.setAttribute("loading", "lazy");
    img.setAttribute("decoding", "async");
    images.push(src.replace(/^\.\//, ""));
    const parent = img.parentElement;
    if (parent?.tagName === "P" && parent.childNodes.length === 1) {
      parent.replaceWith(fragment(`<figure class="fig">${img.outerHTML}</figure>`));
    }
  }

  // Links between guides carry the slug, so the page can unwrap links to guides not live yet.
  for (const link of [...a.querySelectorAll('a[href^="/guides/"]')]) {
    const m = /^\/guides\/([\w-]+)(#[\w-]*)?$/.exec(link.getAttribute("href") ?? "");
    if (!m?.[1] || !knownSlugs.has(m[1])) {
      link.replaceWith(...link.childNodes);
      continue;
    }
    link.setAttribute("data-guide", m[1]);
  }

  return { html: a.innerHTML, images, words } satisfies RenderedGuide;
}

function decorateText(root: DomEl) {
  const walk = (node: DomNode) => {
    for (const child of [...node.childNodes]) {
      if (isElement(child)) {
        if (!/^(A|CODE)$/.test(child.tagName)) walk(child);
        continue;
      }
      if (child.nodeType !== 3) continue;
      const original = esc(child.nodeValue ?? "");
      const html = deco(original);
      if (html === original) continue;
      const span = root.ownerDocument.createElement("span");
      span.innerHTML = html;
      child.replaceWith(...span.childNodes);
    }
  };
  walk(root);
}
