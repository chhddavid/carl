import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { servicesContext } from "../context.js";
import { authForm } from "../../src/auth-form.js";
import { REPO_URL, SUPPORT_URL as ISSUES_URL } from "../site.js";
import { AddToSlack } from "../site/add-to-slack.js";
import { pageMeta } from "../site/head.js";
import { useRepoStats } from "../site/repo-stats.js";
import type { Route } from "./+types/home.js";

// The web app type-checks against Workers types, which have no DOM media or clipboard APIs.
interface Media {
  muted: boolean;
  readonly paused: boolean;
  play(): Promise<void>;
}
interface Clipboard {
  writeText(text: string): Promise<void>;
}
const isMedia = (value: unknown): value is Media =>
  typeof value === "object" && value !== null && "muted" in value && "play" in value;
const isClipboard = (value: unknown): value is Clipboard =>
  typeof value === "object" && value !== null && "writeText" in value;
function browserClipboard(): Clipboard | null {
  const navigator: unknown = Reflect.get(globalThis, "navigator");
  if (typeof navigator !== "object" || navigator === null) return null;
  const clipboard: unknown = Reflect.get(navigator, "clipboard");
  return isClipboard(clipboard) ? clipboard : null;
}

// The receipt script is plain browser JavaScript, and the Workers types have no DOM.
interface ScriptTag {
  src: string;
  remove(): void;
}
interface Page {
  createElement(tag: "script"): ScriptTag;
  readonly body: { append(node: ScriptTag): void };
}
const isPage = (value: unknown): value is Page =>
  typeof value === "object" && value !== null && "createElement" in value && "body" in value;
function loadReceiptScript(): () => void {
  const page: unknown = Reflect.get(globalThis, "document");
  if (!isPage(page)) return () => undefined;
  const script = page.createElement("script");
  script.src = "/assets/receipt/receipt.js?v=1";
  page.body.append(script);
  return () => {
    script.remove();
  };
}

const AGENT_PROMPT =
  "set up carl, the open-source ai employee for slack, on my cloudflare account. follow the steps in https://hirecarl.com/start.md";

// The models tape scrolls, so its names render twice back to back.
const MODEL_LOGOS = [
  ["claude", "claude opus"],
  ["claude", "claude sonnet"],
  ["claude", "claude haiku"],
  ["openai", "chatgpt"],
  ["gemini", "gemini"],
  ["openrouter", "openrouter"],
] as const;

function ModelNames() {
  return (
    <>
      {MODEL_LOGOS.map(([logo, name]) => (
        <span key={name}>
          <img src={`/assets/logos/${logo}.svg?v=1`} alt="" />
          {name}
        </span>
      ))}
      <span className="muted">more coming</span>
    </>
  );
}

// Rafa's message appears in the channel and again in the thread.
function RafaAsks({ children }: { readonly children?: ReactNode }) {
  return (
    <div className="sk-msg">
      <span className="sk-av">
        <img src="/assets/avatars/rafa.jpg?v=1" alt="" />
      </span>
      <div>
        <p className="sk-who">
          rafa <time>9:02 am</time>
        </p>
        <p>
          <b className="sk-at">@carl</b> fix this bug:{" "}
          <span className="sk-link">github.com/acme/web/issues/214</span>
        </p>
        {children}
      </div>
    </div>
  );
}

function CarlSays({ time, children }: { readonly time: string; readonly children: ReactNode }) {
  return (
    <div className="sk-msg">
      <span className="sk-av a-c">
        <img className="px" src="/assets/px/carl-open.png?v=1" alt="" width="24" height="26" />
      </span>
      <div className="grow">
        <p className="sk-who">
          carl <em>app</em> <time>{time}</time>
        </p>
        {children}
      </div>
    </div>
  );
}

function ComposeTools() {
  return (
    <div className="sk-tool sk-tool-b">
      <span className="plus">+</span>
      <span>Aa</span>
      <span>@</span>
      <span className="sk-send">
        <svg viewBox="0 0 16 16">
          <path d="M2 8 14 2.5 11 14 8 9.5z" fill="currentColor" />
        </svg>
      </span>
    </div>
  );
}

export const meta: Route.MetaFunction = () =>
  pageMeta({
    path: "/",
    title: "carl: the free, open-source viktor alternative for slack",
    description:
      "Carl is an AI employee in your Slack and the free, open-source Viktor alternative. He fixes bugs, opens pull requests and runs scheduled tasks. Each task costs what the AI costs us + a flat 20%. Or self-host it free, it is open source.",
    ogTitle: "carl: an ai employee in your slack",
    ogDescription:
      "the free, open-source viktor alternative. each task costs what the ai costs us + a flat 20%. or self-host free, it is open source.",
  });

export function loader({ request }: Route.LoaderArgs) {
  return { signInFailed: new URL(request.url).searchParams.get("error") === "signin" };
}

// Every Add to Slack button posts here: it starts Sign in with Slack, which returns to /app.
export function action({ request, context }: Route.ActionArgs) {
  return authForm(request, context.get(servicesContext)(), "signIn");
}

export default function Home({ loaderData }: Route.ComponentProps) {
  const stats = useRepoStats();

  // Demo video sound toggle. React doesn't render the muted attribute on the server,
  // so make sure the video is muted (and so allowed to autoplay) once it mounts.
  const video = useRef<Media | null>(null);
  const [muted, setMuted] = useState(true);
  useEffect(() => {
    const v = video.current;
    if (!v) return;
    v.muted = true;
    if (v.paused) v.play().catch(() => undefined);
  }, []);
  const toggleSound = () => {
    const v = video.current;
    if (!v) return;
    v.muted = !v.muted;
    if (!v.muted) v.play().catch(() => undefined);
    setMuted(v.muted);
  };

  // Copy button for the agent prompt
  const [copied, setCopied] = useState(false);
  const [tipOpen, setTipOpen] = useState(false);
  const closeTip = () => {
    setTipOpen(false);
  };
  const copyPrompt = () => {
    const clipboard = browserClipboard();
    if (!clipboard) return;
    clipboard
      .writeText(AGENT_PROMPT)
      .then(() => {
        setCopied(true);
        setTimeout(() => {
          setCopied(false);
        }, 1600);
      })
      .catch(() => undefined);
  };

  // The cost receipt is a self-contained animation (public/assets/receipt/receipt.js?v=1). It mounts on
  // every [data-receipt] element when the script runs, so load it once the page has rendered.
  useEffect(() => loadReceiptScript(), []);

  return (
    <main>
      {/* hero */}
      <section className="hero">
        <a className="hero-badge" href="#compare">
          <span className="hb-dot" aria-hidden="true"></span>the free, open-source alternative to
          viktor
          <svg viewBox="0 0 12 12" aria-hidden="true">
            <path
              d="m4.5 2.5 3.5 3.5-3.5 3.5"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </a>
        <h1>an ai employee in your slack.</h1>
        <p className="lede">
          {"tag "}
          <b className="at-l">@carl</b>
          {" in a thread. he fixes bugs, opens the pull request and asks before anything risky."}
          <br className="lb" />
          {"runs on "}
          <span className="chip-in">
            <img src="/assets/logos/claude.svg?v=1" alt="" width="15" height="15" />
            claude
          </span>
          {", "}
          <span className="chip-in">
            <img src="/assets/logos/openai.svg?v=1" alt="" width="15" height="15" />
            chatgpt
          </span>
          {", "}
          <span className="chip-in">
            <img src="/assets/logos/gemini.svg?v=1" alt="" width="15" height="15" />
            gemini
          </span>
          {" or "}
          <span
            className={tipOpen ? "chip-in chip-more is-open" : "chip-in chip-more"}
            role="button"
            tabIndex={0}
            aria-expanded={tipOpen}
            aria-describedby="more-tip"
            onClick={() => {
              setTipOpen((open) => !open);
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                setTipOpen((open) => !open);
              } else if (event.key === "Escape") {
                setTipOpen(false);
              }
            }}
          >
            many others
            <span className="tip" id="more-tip" role="tooltip">
              <img src="/assets/logos/openrouter.svg?v=1" alt="" width="14" height="14" />
              through openrouter: deepseek, llama, mistral, qwen, grok, kimi and hundreds more.
            </span>
          </span>
          {tipOpen && (
            <button
              type="button"
              className="tip-scrim"
              tabIndex={-1}
              aria-hidden="true"
              onClick={closeTip}
              onTouchMove={closeTip}
              onWheel={closeTip}
            />
          )}
          . bring your own key, or use prepaid credits.
        </p>
        <div className="cta">
          <AddToSlack className="btn btn-dark">
            <img
              className="slack"
              src="/assets/logos/slack.svg?v=1"
              alt=""
              width="17"
              height="17"
            />
            {" add to slack "}
          </AddToSlack>
          <a className="btn btn-light" href={REPO_URL}>
            <img src="/assets/logos/github.svg?v=1" alt="" width="17" height="17" />
            star on github
            <b className="cnt" hidden={!stats.stars}>
              {stats.stars}
            </b>
          </a>
        </div>
        {loaderData.signInFailed && (
          <p className="signin-error" role="alert">
            slack sign-in didn’t finish. try again. if slack asks you to verify by email, finish
            that, then come back here and sign in again.
          </p>
        )}
      </section>
      {/* slack hero */}
      <div className="stage-wrap">
        <div className="sk-stage">
          <div
            className="sk"
            role="img"
            aria-label="a slack workspace where carl fixes a github issue in a thread and links the pull request"
          >
            <div className="sk-top">
              <span className="dots">
                <i></i>
                <i></i>
                <i></i>
              </span>
              <span className="sk-arrows">
                <svg viewBox="0 0 16 16">
                  <path d="M10 3 5 8l5 5" fill="none" stroke="currentColor" strokeWidth="1.6" />
                </svg>
                <svg viewBox="0 0 16 16">
                  <path d="m6 3 5 5-5 5" fill="none" stroke="currentColor" strokeWidth="1.6" />
                </svg>
                <svg viewBox="0 0 16 16">
                  <circle
                    cx="8"
                    cy="8"
                    r="5.5"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.4"
                  />
                  <path
                    d="M8 5v3.2l2 1.3"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.4"
                    strokeLinecap="round"
                  />
                </svg>
              </span>
              <span className="sk-search">
                <svg viewBox="0 0 16 16">
                  <circle
                    cx="7"
                    cy="7"
                    r="4.5"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.5"
                  />
                  <path d="m10.5 10.5 3 3" stroke="currentColor" strokeWidth="1.5" />
                </svg>
                search acme startup
              </span>
              <span className="sk-help">?</span>
            </div>
            <div className="sk-app">
              <nav className="sk-rail" aria-hidden="true">
                <span className="sk-ws-tile">AS</span>
                <span className="sk-ri on">
                  <svg viewBox="0 0 20 20">
                    <path
                      d="M3 9.5 10 4l7 5.5V16a1 1 0 0 1-1 1h-3.5v-4.5h-5V17H4a1 1 0 0 1-1-1z"
                      fill="currentColor"
                    />
                  </svg>
                  <em>home</em>
                </span>
                <span className="sk-ri">
                  <svg viewBox="0 0 20 20">
                    <path
                      d="M4 5h12v8H8l-4 3z"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.6"
                      strokeLinejoin="round"
                    />
                  </svg>
                  <em>dms</em>
                </span>
                <span className="sk-ri">
                  <svg viewBox="0 0 20 20">
                    <path
                      d="M10 3a4.5 4.5 0 0 0-4.5 4.5V11L4 14h12l-1.5-3V7.5A4.5 4.5 0 0 0 10 3zM8 16a2 2 0 0 0 4 0"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.6"
                    />
                  </svg>
                  <em>activity</em>
                </span>
                <span className="sk-ri">
                  <svg viewBox="0 0 20 20">
                    <path
                      d="M6 3.5h8a1 1 0 0 1 1 1V17l-5-3.4L5 17V4.5a1 1 0 0 1 1-1z"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.6"
                      strokeLinejoin="round"
                    />
                  </svg>
                  <em>later</em>
                </span>
                <span className="sk-ri">
                  <svg viewBox="0 0 20 20">
                    <circle cx="5" cy="10" r="1.6" fill="currentColor" />
                    <circle cx="10" cy="10" r="1.6" fill="currentColor" />
                    <circle cx="15" cy="10" r="1.6" fill="currentColor" />
                  </svg>
                  <em>more</em>
                </span>
              </nav>
              <aside className="sk-side">
                <div className="sk-ws">
                  <p>
                    {"acme startup "}
                    <svg viewBox="0 0 12 12">
                      <path
                        d="m3 4.5 3 3 3-3"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.5"
                      />
                    </svg>
                  </p>
                  <span className="sk-ws-ic">
                    <svg viewBox="0 0 16 16">
                      <path
                        d="M3 5h10M5 8h6M7 11h2"
                        stroke="currentColor"
                        strokeWidth="1.5"
                        strokeLinecap="round"
                      />
                    </svg>
                    <svg viewBox="0 0 16 16">
                      <path
                        d="M9.5 3H4a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1V6.5M7 9l.4-2 5-5 1.6 1.6-5 5z"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.4"
                        strokeLinejoin="round"
                      />
                    </svg>
                  </span>
                </div>
                <p className="sk-i">
                  <svg viewBox="0 0 16 16">
                    <path
                      d="M3 4h10v6H6l-3 2.5z"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.4"
                    />
                  </svg>
                  threads
                </p>
                <p className="sk-i">
                  <svg viewBox="0 0 16 16">
                    <path
                      d="M3 9a5 5 0 0 1 10 0v2H11V9M5 11H3V9"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.4"
                    />
                  </svg>
                  huddles
                </p>
                <p className="sk-i">
                  <svg viewBox="0 0 16 16">
                    <path
                      d="m3 13 1-3.5L11 2.5l2.5 2.5-7 7z"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.4"
                    />
                  </svg>
                  drafts & sent
                </p>
                <p className="sk-h">
                  <svg className="car" viewBox="0 0 12 12">
                    <path d="M3 4.5h6L6 8z" fill="currentColor" />
                  </svg>
                  channels
                </p>
                <p className="sk-i">
                  <span className="hash">#</span>general
                </p>
                <p className="sk-i on">
                  <span className="hash">#</span>eng
                </p>
                <p className="sk-i">
                  <span className="hash">#</span>growth
                </p>
                <p className="sk-i">
                  <span className="hash">#</span>support
                </p>
                <p className="sk-h">
                  <svg className="car" viewBox="0 0 12 12">
                    <path d="M3 4.5h6L6 8z" fill="currentColor" />
                  </svg>
                  direct messages
                </p>
                <p className="sk-i">
                  <span className="sk-mini sk-pres">
                    <img src="/assets/avatars/rafa.jpg?v=1" alt="" />
                  </span>
                  rafa
                </p>
                <p className="sk-i">
                  <span className="sk-mini sk-pres">
                    <img src="/assets/avatars/maya.jpg?v=1" alt="" />
                  </span>
                  maya
                </p>
                <p className="sk-h">
                  <svg className="car" viewBox="0 0 12 12">
                    <path d="M3 4.5h6L6 8z" fill="currentColor" />
                  </svg>
                  apps
                </p>
                <p className="sk-i bold">
                  <span className="sk-mini a-c">
                    <img
                      className="px"
                      src="/assets/px/carl-open.png?v=1"
                      alt=""
                      width="14"
                      height="15"
                    />
                  </span>
                  carl
                </p>
              </aside>
              <section className="sk-chan">
                <header className="sk-head">
                  <p className="sk-title">
                    <span className="hash">#</span>
                    {" eng "}
                    <svg viewBox="0 0 12 12">
                      <path
                        d="m3 4.5 3 3 3-3"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.5"
                      />
                    </svg>
                  </p>
                  <span className="sk-members">
                    <i>
                      <img src="/assets/avatars/rafa.jpg?v=1" alt="" />
                    </i>
                    <i>
                      <img src="/assets/avatars/maya.jpg?v=1" alt="" />
                    </i>
                    <i className="a-c">
                      <img
                        className="px"
                        src="/assets/px/carl-open.png?v=1"
                        alt=""
                        width="12"
                        height="13"
                      />
                    </i>
                    12
                  </span>
                </header>
                <div className="sk-tabs">
                  <span className="on">
                    <svg viewBox="0 0 16 16">
                      <path
                        d="M2.5 3.5h11v7.5H6l-3.5 2.5z"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.4"
                        strokeLinejoin="round"
                      />
                    </svg>
                    messages
                  </span>
                  <span>
                    <svg viewBox="0 0 16 16">
                      <path
                        d="M4 2.5h5.5L12.5 5.5v8H4z"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.4"
                        strokeLinejoin="round"
                      />
                    </svg>
                    canvas
                  </span>
                  <span>
                    <svg viewBox="0 0 16 16">
                      <path
                        d="M2.5 4.5a1 1 0 0 1 1-1h3l1.5 1.5h4.5a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1h-9a1 1 0 0 1-1-1z"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.4"
                        strokeLinejoin="round"
                      />
                    </svg>
                    files
                  </span>
                  <span className="sk-tab-plus">+</span>
                </div>
                <div className="sk-feed">
                  <p className="sk-day">
                    <span>today</span>
                  </p>
                  <div className="sk-msg">
                    <span className="sk-av">
                      <img src="/assets/avatars/maya.jpg?v=1" alt="" />
                    </span>
                    <div>
                      <p className="sk-who">
                        {"maya "}
                        <time>8:51 am</time>
                      </p>
                      <p>pricing page deploy is out</p>
                      <p className="sk-reacts">
                        <span>🎉 3</span>
                      </p>
                    </div>
                  </div>
                  <RafaAsks>
                    <p className="sk-reacts">
                      <span className="me">👀 2</span>
                    </p>
                    <p className="sk-replies">
                      <i className="a-c">
                        <img
                          className="px"
                          src="/assets/px/carl-open.png?v=1"
                          alt=""
                          width="12"
                          height="13"
                        />
                      </i>
                      <b>2 replies</b>
                      <span>last reply today at 9:07 am</span>
                    </p>
                  </RafaAsks>
                </div>
                <div className="sk-compose sk-compose-s">
                  <p className="ph">message #eng</p>
                  <ComposeTools />
                </div>
              </section>
              <section className="sk-thread">
                <header className="sk-head">
                  <p className="sk-title">
                    {"thread "}
                    <span className="sk-sub"># eng</span>
                  </p>
                  <span className="sk-x">×</span>
                </header>
                <div className="sk-feed">
                  <RafaAsks />
                  <p className="sk-div">
                    <span>2 replies</span>
                  </p>
                  <CarlSays time="9:06 am">
                    <p>
                      found it. the checkout button uses a click api that safari doesn't support, so
                      the tap does nothing. i swapped it out on a new branch and added a test.
                    </p>
                    <div className="diff">
                      <p>
                        <span>CheckoutButton.tsx</span>
                        <b className="add">+12</b> <b className="del">−4</b>
                      </p>
                      <p>
                        <span>checkout.test.ts</span>
                        <b className="add">+28</b>
                      </p>
                      <p className="pass">tests passing</p>
                    </div>
                  </CarlSays>
                  <CarlSays time="9:07 am">
                    <p>
                      pull request is open on branch carl/fix-safari-checkout. it is yours to review
                      and merge.
                    </p>
                    <div className="sk-unfurl">
                      <p className="sk-u-src">
                        <img src="/assets/logos/github.svg?v=1" alt="" width="14" height="14" />
                        github
                      </p>
                      <p className="sk-u-t">fix safari checkout click handler #482</p>
                      <p className="sk-u-m">
                        acme/web · 2 files changed · github.com/acme/web/pull/482
                      </p>
                    </div>
                    <p className="sk-reacts">
                      <span className="me">🎉 3</span>
                      <span>🚀 1</span>
                      <span className="add-r">
                        <svg viewBox="0 0 20 20">
                          <circle
                            cx="9"
                            cy="10"
                            r="6"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="1.4"
                          />
                          <circle cx="7" cy="9" r=".9" fill="currentColor" />
                          <circle cx="11" cy="9" r=".9" fill="currentColor" />
                          <path
                            d="M6.8 11.6a2.6 2.6 0 0 0 4.4 0"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="1.3"
                          />
                          <path d="M16 2v4M14 4h4" stroke="currentColor" strokeWidth="1.4" />
                        </svg>
                      </span>
                    </p>
                    <p className="sk-ctx sk-cost">
                      {"this task cost "}
                      <b>$0.102</b>
                      <span>model $0.075 + server $0.010 + carl 20% $0.017</span>
                    </p>
                  </CarlSays>
                </div>
                <div className="sk-compose">
                  <div className="sk-tool">
                    <b>B</b>
                    <i>I</i>
                    <s>S</s>
                    <span className="sep"></span>
                    <svg viewBox="0 0 16 16">
                      <path
                        d="M7 9a3 3 0 0 0 4.2 0l2-2A3 3 0 0 0 9 2.8L8 3.8M9 7a3 3 0 0 0-4.2 0l-2 2A3 3 0 0 0 7 13.2l1-1"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.3"
                      />
                    </svg>
                    <span className="sep"></span>
                    <svg viewBox="0 0 16 16">
                      <path
                        d="M6 4h8M6 8h8M6 12h8M2.5 4h1M2.5 8h1M2.5 12h1"
                        stroke="currentColor"
                        strokeWidth="1.3"
                      />
                    </svg>
                    <span className="sep"></span>
                    <svg viewBox="0 0 16 16">
                      <path
                        d="M5.5 4 2 8l3.5 4M10.5 4 14 8l-3.5 4"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.3"
                      />
                    </svg>
                  </div>
                  <p className="ph">reply...</p>
                  <ComposeTools />
                </div>
                <p className="sk-also">
                  <i></i>also send to #eng
                </p>
              </section>
            </div>
          </div>
        </div>
        <p className="sk-cap">
          the flow that works today: tag carl on a github issue. he finds the cause, fixes it on his
          own branch, runs the tests and posts the pull request. he can never merge it, a human
          does. and the last line of every task is what it cost.
        </p>
        <p className="star-cta">
          <img className="px" src="/assets/px/coin.png?v=1" alt="" width="18" height="18" />
          {" if carl is useful, "}
          <a href={REPO_URL}>star the repo</a>. it helps other teams find him.
        </p>
      </div>
      {/* transparency: the receipt */}
      <section className="costs" id="costs" aria-labelledby="costs-h">
        <p className="costs-k">what a task costs</p>
        <h2 id="costs-h">
          <span>
            {"each task costs what the ai costs us + a flat "}
            <mark>20%</mark>.
          </span>{" "}
          <span className="costs-b">or use your own key and pay us $0 on top.</span>
        </h2>
        <p className="costs-p">
          every task ends with a receipt in the thread: the model, the coding server time and our
          20%, in dollars. admins can cap each member's monthly spend.
        </p>
        <div className="cost-receipt" data-receipt></div>
        <div className="cost-vs">
          <article className="cost-vs-c cost-vs-carl">
            <p className="cost-vs-k">carl, this task</p>
            <p className="cost-vs-n">$0.102</p>
            <p className="cost-vs-d">the exact dollars, on the receipt above.</p>
          </article>
          <article className="cost-vs-c">
            <p className="cost-vs-k">viktor, a quick task</p>
            <p className="cost-vs-n">$0.25 to $0.75</p>
            <p className="cost-vs-d">100 to 300 credits, their estimate.</p>
          </article>
          <article className="cost-vs-c">
            <p className="cost-vs-k">viktor, a complex workflow</p>
            <p className="cost-vs-n">$1.25 to $3.75</p>
            <p className="cost-vs-d">
              500 to 1,500 credits, their estimate. their example is a website change, ready to
              review.
            </p>
          </article>
        </div>
        <p className="vs-src cost-vs-src">
          viktor does not publish an exact cost per task, so these are their own estimates at $2.50
          per 1,000 credits. from <a href="https://viktor.com/pricing">viktor.com/pricing</a> and{" "}
          <a href="https://viktor.com/academy/credits-and-billing">
            viktor.com/academy/credits-and-billing
          </a>
          , checked 9 december 2026.
        </p>
      </section>
      {/* credits: what the bill does not tell you */}
      <section className="sec" id="credits">
        <div className="split">
          <h2>credits tell you what you spent. not what it cost.</h2>
          <p>
            viktor sells credits. a credit covers the ai model + viktor's margin, and the split is
            not shown. so you can't tell how much of your bill is the model and how much is the
            markup.
          </p>
        </div>
        <div className="pain">
          <article className="pain-c">
            <p className="pain-k">$2.50</p>
            <h3>per 1,000 credits</h3>
            <p>on all self-serve plans. the team plan is $100 a month for 40,000 credits.</p>
          </article>
          <article className="pain-c">
            <p className="pain-k">100 to 1,500</p>
            <h3>credits per task, estimated</h3>
            <p>
              their own guide: a quick task 100 to 300 credits, a complex workflow 500 to 1,500.
              carl shows the exact dollars for each one.
            </p>
          </article>
          <article className="pain-c">
            <p className="pain-k">?</p>
            <h3>model cost inside a credit</h3>
            <p>
              credits “reflect the work done, including model work across Anthropic, OpenAI, and
              others”. the model cost behind them is not shown.
            </p>
          </article>
          <article className="pain-c">
            <p className="pain-k">top-ups</p>
            <h3>cost more per credit</h3>
            <p>
              run out mid-month and top-ups are billed at a higher per-credit rate than the plan.
            </p>
          </article>
          <article className="pain-c">
            <p className="pain-k">reviews</p>
            <h3>surprise usage</h3>
            <p>
              public reviews on product hunt mention unexpected credit use from scheduled tasks, and
              top-up pricing.
            </p>
          </article>
        </div>
        <div className="vs-carl-bill">
          <img className="px" src="/assets/px/coin.png?v=1" alt="" width="32" height="32" />
          <p>
            <b>on carl, every task has a receipt.</b>
            {
              " what the ai and the coding server cost us, in dollars + a flat 20%. admins can cap each member's monthly spend. or use your own key: $0 on top."
            }
          </p>
        </div>
        <p className="vs-src">
          {"facts from "}
          <a href="https://viktor.com/pricing">viktor.com/pricing</a>
          {", "}
          <a href="https://viktor.com/academy/credits-and-billing">
            viktor.com/academy/credits-and-billing
          </a>
          {
            " and public viktor reviews on product hunt, checked 9 december 2026. viktor's margin is not public, so we don't guess it."
          }
        </p>
      </section>
      {/* carl vs viktor */}
      <section className="sec" id="compare">
        <div className="split">
          <h2>carl and viktor, line by line.</h2>
          <p>
            same idea: an ai employee you tag in a thread. the difference is how the bill works, who
            owns the code, and where it runs.
          </p>
        </div>
        <div className="vs" role="table" aria-label="carl compared with viktor">
          <div className="vs-row vs-head" role="row">
            <span role="columnheader"></span>
            <span role="columnheader" className="vs-carl">
              <img
                className="px"
                src="/assets/px/carl-open.png?v=1"
                alt=""
                width="20"
                height="21"
              />
              {" carl"}
            </span>
            <span role="columnheader">viktor</span>
          </div>
          <div className="vs-row" role="row">
            <span role="rowheader">how you pay</span>
            <span role="cell">
              $39/mo per workspace, includes $39 of credits that reset monthly. or $0 on top with
              your own key
            </span>
            <span role="cell">credits. team plan is $100 a month for 40,000 credits</span>
          </div>
          <div className="vs-row" role="row">
            <span role="rowheader">model cost behind the price</span>
            <span className="yes" role="cell">
              shown in dollars on every task
            </span>
            <span role="cell">not shown. credits cover model work across providers</span>
          </div>
          <div className="vs-row" role="row">
            <span role="rowheader">cost of a task</span>
            <span role="cell">what the ai costs us + 20%. the exact dollars, on a receipt</span>
            <span role="cell">
              their estimate: quick tasks 100 to 300 credits, complex workflows 500 to 1,500
            </span>
          </div>
          <div className="vs-row" role="row">
            <span role="rowheader">top-ups</span>
            <span role="cell">from $10, never expire. model cost + 20%</span>
            <span role="cell">billed at a higher per-credit rate than the plan</span>
          </div>
          <div className="vs-row" role="row">
            <span role="rowheader">open source</span>
            <span className="yes" role="cell">
              yes
            </span>
            <span role="cell">not listed</span>
          </div>
          <div className="vs-row" role="row">
            <span role="rowheader">self-host on your servers</span>
            <span className="yes" role="cell">
              yes, free
            </span>
            <span role="cell">not listed</span>
          </div>
          <div className="vs-row" role="row">
            <span role="rowheader">bring your own ai key</span>
            <span className="yes" role="cell">
              yes, anthropic or openrouter
            </span>
            <span role="cell">not listed</span>
          </div>
          <div className="vs-row" role="row">
            <span role="rowheader">spend limits</span>
            <span role="cell">per member, set by admins</span>
            <span role="cell">tailored limits on the enterprise plan</span>
          </div>
          <div className="vs-row" role="row">
            <span role="rowheader">asks before risky actions</span>
            <span className="yes" role="cell">
              yes
            </span>
            <span className="yes" role="cell">
              yes
            </span>
          </div>
          <div className="vs-row" role="row">
            <span role="rowheader">where it works</span>
            <span role="cell">
              <span className="in-logo">
                <img src="/assets/logos/slack.svg?v=1" alt="" width="15" height="15" />
                slack
              </span>
            </span>
            <span role="cell">slack, teams, discord and web</span>
          </div>
          <div className="vs-row" role="row">
            <span role="rowheader">tools</span>
            <span role="cell">
              <span className="in-logo">
                <img src="/assets/logos/github.svg?v=1" alt="" width="15" height="15" />
                github
              </span>
              {" and any mcp server"}
            </span>
            <span role="cell">9,800+ tools listed</span>
          </div>
        </div>
        <p className="vs-src">
          {"viktor facts from "}
          <a href="https://viktor.com">viktor.com</a>
          {", "}
          <a href="https://viktor.com/pricing">viktor.com/pricing</a>
          {" and "}
          <a href="https://viktor.com/academy/credits-and-billing">
            viktor.com/academy/credits-and-billing
          </a>
          , checked 9 december 2026. "not listed" means we could not find it on those pages.
        </p>
      </section>
      {/* works with */}
      <div className="works">
        <span className="works-l">works with</span>
        <span className="logo">
          <img src="/assets/logos/claude.svg?v=1" alt="" width="20" height="20" />
          claude
        </span>
        <span className="logo">
          <img src="/assets/logos/openai.svg?v=1" alt="" width="20" height="20" />
          chatgpt
        </span>
        <span className="logo">
          <img src="/assets/logos/gemini.svg?v=1" alt="" width="20" height="20" />
          gemini
        </span>
        <span className="logo">
          <img src="/assets/logos/openrouter.svg?v=1" alt="" width="20" height="20" />
          openrouter
        </span>
        <span className="logo">
          <img src="/assets/logos/slack.svg?v=1" alt="" width="20" height="20" />
          slack
        </span>
        <span className="logo">
          <img src="/assets/logos/github.svg?v=1" alt="" width="20" height="20" />
          github
        </span>
        <span className="logo">
          <img src="/assets/logos/linear.svg?v=1" alt="" width="20" height="20" />
          linear
        </span>
        <span className="logo">
          <img src="/assets/logos/tavily.svg?v=1" alt="" width="20" height="20" />
          tavily
        </span>
        <span className="logo">
          <img src="/assets/logos/mcp.svg?v=1" alt="" width="20" height="20" />
          any mcp tool
        </span>
        <span className="logo muted">more coming</span>
      </div>
      {/* demo video */}
      <section className="sec">
        <div className="split">
          <h2>see carl work in 30 seconds.</h2>
          <p>
            tag him in slack, hand him a job, and get back to your day. he remembers how your team
            works and asks before the scary stuff.
          </p>
        </div>
        <div className="stage-wrap stage-wrap-in">
          <div className="stage scene-sky">
            <div className="demo">
              <video
                ref={(node) => {
                  video.current = isMedia(node) ? node : null;
                }}
                className="demo-v"
                src="/assets/video/carl-demo.mp4?v=1"
                poster="/assets/video/carl-demo-poster.jpg?v=1"
                autoPlay
                muted
                loop
                playsInline
                preload="metadata"
                aria-label="30 second demo of carl in slack"
              ></video>
              <button className="snd" type="button" aria-pressed={!muted} onClick={toggleSound}>
                {muted ? "sound on" : "sound off"}
              </button>
            </div>
            <img
              className="px stage-carl"
              src="/assets/px/carl-open.png?v=1"
              alt=""
              width="72"
              height="77"
            />
          </div>
        </div>
      </section>
      {/* statement */}
      <section className="statement">
        <p>
          {"@ carl "}
          <img className="px ic" src="/assets/px/chart.png?v=1" alt="" width="46" height="27" />
          {" with what you need. he does the work with your "}
          <span className="nw">
            {"tools "}
            <img className="px ic" src="/assets/px/mail.png?v=1" alt="" width="40" height="28" />
          </span>
          {" and asks before the scary "}
          <span className="nw">
            {"stuff "}
            <img className="px ic" src="/assets/px/bug.png?v=1" alt="" width="34" height="34" />.
          </span>
        </p>
      </section>
      {/* jobs band */}
      <section className="band-wrap">
        <div className="band scene-jobs">
          <div className="jobs-card">
            <div className="jobs-copy">
              <h2>give carl any job.</h2>
              <p>what he does today. tag him in a thread and get back to your day.</p>
              <p className="cost-tag">cost shown on every task</p>
            </div>
            <ul className="jobs">
              <li>
                <img className="px" src="/assets/px/bug.png?v=1" alt="" width="26" height="26" />
                <div>
                  <b>bugs</b>
                  <span>give him a github issue, get back a pull request</span>
                </div>
              </li>
              <li>
                <img
                  className="px"
                  src="/assets/px/calendar.png?v=1"
                  alt=""
                  width="26"
                  height="26"
                />
                <div>
                  <b>routines</b>
                  <span>reminders and recurring posts, on your schedule</span>
                </div>
              </li>
              <li>
                <img className="px" src="/assets/px/chart.png?v=1" alt="" width="34" height="20" />
                <div>
                  <b>linear summaries</b>
                  <span>what happened this week, in plain text</span>
                </div>
              </li>
              <li>
                <img className="px" src="/assets/px/mail.png?v=1" alt="" width="30" height="21" />
                <div>
                  <b>notes to action items</b>
                  <span>paste your notes, get owners and due dates</span>
                </div>
              </li>
              <li>
                <img
                  className="px"
                  src="/assets/px/carl-open.png?v=1"
                  alt=""
                  width="24"
                  height="26"
                />
                <div>
                  <b>research</b>
                  <span>web research with sources, as a csv table</span>
                </div>
              </li>
              <li>
                <img className="px" src="/assets/px/coin.png?v=1" alt="" width="22" height="22" />
                <div>
                  <b>approvals and limits</b>
                  <span>asks before writing to your tools, stops at your spend cap</span>
                </div>
              </li>
            </ul>
          </div>
        </div>
      </section>
      {/* features grid */}
      <section className="sec">
        <div className="split">
          <h2>one employee. all your tools.</h2>
          <p>
            carl lives in your slack, works in his own sandbox, remembers how your team does things,
            and never spends more than you allow.
          </p>
        </div>
        <div className="grid2">
          <article className="card">
            <h3>carl has his own sandbox</h3>
            <p>
              with the coding add-on, he clones your repo, makes the change on a new branch, runs
              the tests and opens the pull request.
            </p>
            <p className="cost-tag">server time on the receipt, at cost + 20%</p>
            <div className="ui">
              <div className="steps-mini">
                <div className="sm done">
                  <span>01</span>clone acme/web<i></i>
                </div>
                <div className="sm done">
                  <span>02</span>run the tests<i></i>
                </div>
                <div className="sm">
                  <span>03</span>open the pull request<i></i>
                </div>
              </div>
              <div className="term">
                <p>
                  <span>$</span>
                  {" pnpm test"}
                </p>
                <p className="ok">42 passed, 0 failed</p>
                <p className="ok">pushed branch fix/safari-checkout</p>
              </div>
            </div>
          </article>
          <article className="card">
            <h3>ask once and it becomes a routine</h3>
            <p>
              tell carl what to do and when. he runs it on time and posts the result where your team
              will see it.
            </p>
            <p className="cost-tag">cost shown on every run</p>
            <div className="ui">
              <div className="bubble">
                every monday at 9, post a reminder to share last week's wins
              </div>
              <div className="rt">
                <img className="px" src="/assets/px/chart.png?v=1" alt="" width="22" height="13" />
                <div>
                  <b>monday wins and priorities</b>
                  <span>every monday at 9:00</span>
                </div>
                <i className="tog on"></i>
              </div>
              <div className="rt">
                <img src="/assets/logos/linear.svg?v=1" alt="" width="16" height="16" />
                <div>
                  <b>weekly linear summary</b>
                  <span>every friday at 16:00</span>
                </div>
                <i className="tog on"></i>
              </div>
              <div className="rt">
                <img className="px" src="/assets/px/mail.png?v=1" alt="" width="20" height="14" />
                <div>
                  <b>standup reminder</b>
                  <span>paused</span>
                </div>
                <i className="tog"></i>
              </div>
            </div>
          </article>
          <article className="card">
            <h3>carl remembers everything</h3>
            <p>
              who owns what, how you name things, how your team likes it done. no re-explaining
              every time.
            </p>
            <div className="ui">
              <p className="ui-h">
                {"carl's notes on acme "}
                <span>9 so far</span>
              </p>
              <div className="tags">
                <span className="t-b">rafa owns billing</span>
                <span className="t-y">reports on mondays</span>
                <span className="t-p">no meetings before 10</span>
                <span className="t-g">linear team = eng</span>
                <span className="t-b">prs need a test</span>
                <span className="t-o">ship on thursdays</span>
                <span className="t-p">churn alerts over 3%</span>
              </div>
            </div>
          </article>
          <article className="card">
            <h3>it asks before the scary stuff</h3>
            <p>
              reading runs on its own. writes to your tools wait for a yes in slack, and deleting or
              messaging outside always does. he can never merge a pull request.
            </p>
            <div className="ui">
              <div className="ask ask-card">
                <p>
                  <img
                    className="px"
                    src="/assets/px/calendar.png?v=1"
                    alt=""
                    width="16"
                    height="16"
                  />
                  {" carl wants to "}
                  <b>create a scheduled task</b>
                </p>
                <div className="mail">
                  every monday at 9:00 in #general
                  <br />
                  post a reminder to share last week's wins and this week's priorities.
                </div>
                <p className="ask-reply">
                  {"reply "}
                  <b>confirm</b>
                  {" in the thread to create it."}
                </p>
              </div>
            </div>
          </article>
          <article className="card">
            <h3>spend limits for every member</h3>
            <p>
              admins set a monthly cap per person. carl stops at the limit, so the bill never runs
              away.
            </p>
            <p className="cost-tag">model cost + 20%, shown on every task</p>
            <div className="ui">
              <div className="lim">
                <b>rafa</b>
                <div className="bar">
                  <i className="w-42"></i>
                </div>
                <span>$8.40 / $20</span>
              </div>
              <div className="lim">
                <b>maya</b>
                <div className="bar">
                  <i className="w-71"></i>
                </div>
                <span>$14.20 / $20</span>
              </div>
              <div className="lim">
                <b>nova</b>
                <div className="bar">
                  <i className="w-18"></i>
                </div>
                <span>$1.80 / $10</span>
              </div>
              <div className="lim">
                <b>sam</b>
                <div className="bar">
                  <i className="full w-100"></i>
                </div>
                <span>$10 / $10</span>
              </div>
            </div>
          </article>
          <article className="card">
            <h3>the laptop can sleep. carl doesn't.</h3>
            <p>
              carl runs on cloudflare, not your machine. scheduled tasks fire on time whether anyone
              is awake or not.
            </p>
            <div className="ui ui-night">
              <div className="night-log">
                <span>02:30</span>opened pr #482, tests passing.
              </div>
              <div className="night-log">
                <span>07:00</span>standup reminder posted in #eng.
              </div>
              <div className="night-log">
                <span>09:00</span>monday wins thread started in #general.
              </div>
            </div>
          </article>
        </div>
      </section>
      {/* tools row */}
      <section className="tools">
        <img className="px" src="/assets/px/carl-open.png?v=1" alt="" width="64" height="68" />
        <div>
          <p className="tools-h">and he plugs into your stack through mcp.</p>
          <div className="tool-chips">
            <span>
              <img src="/assets/logos/github.svg?v=1" alt="" width="16" height="16" />
              github
            </span>
            <span>
              <img src="/assets/logos/linear.svg?v=1" alt="" width="16" height="16" />
              linear
            </span>
            <span>
              <img src="/assets/logos/tavily.svg?v=1" alt="" width="16" height="16" />
              tavily
            </span>
            <span className="muted">
              <img src="/assets/logos/mcp.svg?v=1" alt="" width="16" height="16" />+ any mcp server
            </span>
          </div>
        </div>
      </section>
      {/* models marquee */}
      <section className="sec">
        <h2 className="h-left">bring the ai you already pay for.</h2>
        <div className="tape" aria-hidden="true">
          <div className="tape-track">
            <ModelNames />
            <ModelNames />
          </div>
        </div>
        <div className="cols3">
          <p>
            paste your anthropic key, or an openrouter key for gemini and more. your provider bills
            you directly, and we add $0 on top.
          </p>
          <p>
            or skip the keys and use credits for claude, chatgpt or gemini. each task costs what the
            ai costs us + 20%, on a receipt.
          </p>
          <p>
            self-hosted, carl runs on your own servers. your messages, logins and logs never leave.
          </p>
        </div>
      </section>
      {/* built in the open */}
      <section className="sec" id="open">
        <div className="split">
          <h2>every line of carl is on github.</h2>
          <p>
            free and open source. read the code, fork it, run it on your own cloudflare account, or
            send a pull request. carl is in pre-release, so it is a good time to shape him.
          </p>
        </div>
        <div className="open">
          <div className="open-stats" hidden={!stats.stars}>
            <div className="os">
              <b>{stats.stars}</b>
              <span>stars</span>
            </div>
            {!stats.dropped.includes("commits") && (
              <div className="os">
                <b>{stats.commits}</b>
                <span>commits, last 30 days</span>
              </div>
            )}
            {!stats.dropped.includes("contributors") && (
              <div className="os">
                <b>{stats.contributors}</b>
                <span>contributors</span>
              </div>
            )}
            <div className="os">
              <b>{stats.pushed}</b>
              <span>last update</span>
            </div>
          </div>
          <div className="open-start">
            <p className="open-h">paste this into your ai agent to self-host</p>
            <div className="prompt">
              <code id="agent-prompt">{AGENT_PROMPT}</code>
              <button className="copy" type="button" onClick={copyPrompt}>
                {copied ? "copied" : "copy"}
              </button>
            </div>
            <div className="open-links">
              <a href={REPO_URL}>read the code</a>
              <a href={ISSUES_URL}>open an issue</a>
              <a href={`${REPO_URL}/blob/main/CONTRIBUTING.md`}>contribute</a>
            </div>
          </div>
        </div>
      </section>
      {/* free */}
      <section className="free" id="pricing">
        <p className="free-h">self-hosted, carl is</p>
        <p className="free-word" aria-label="free">
          free
        </p>
        <ul className="free-list">
          <li>$0, forever</li>
          <li>every feature, no locked tier</li>
          <li>free and open source</li>
        </ul>
      </section>
      {/* plans */}
      <section className="sec">
        <div className="split">
          <h2>1 hosted plan. or self-host free.</h2>
          <p>
            same carl either way. hosted, every task costs what the ai costs us + a flat 20%, and
            you see it on a receipt.
          </p>
        </div>
        <div className="plans">
          <article className="plan">
            <div className="plan-art plan-art-sky"></div>
            <div className="plan-body">
              <h3>self-host</h3>
              <p className="plan-sub">on your own servers.</p>
              <p className="price">
                {"$0 "}
                <span>forever. your own ai key.</span>
              </p>
              <a className="btn btn-light btn-block" href={REPO_URL}>
                get the code
              </a>
              <ul>
                <li>every feature</li>
                <li>your data stays with you</li>
                <li>claude or openrouter models</li>
                <li>free and open source</li>
              </ul>
            </div>
          </article>
          <article className="plan">
            <div className="plan-art plan-art-hills"></div>
            <div className="plan-body">
              <h3>hosted, your key</h3>
              <p className="plan-sub">we run carl, you pick the model.</p>
              <p className="price">
                {"$39/mo "}
                <span>per workspace. $0 on top of your ai bill.</span>
              </p>
              <AddToSlack className="btn btn-light btn-block">add to slack</AddToSlack>
              <ul>
                <li>add to slack in minutes</li>
                <li>your provider bills you directly</li>
                <li>spend limits per member</li>
                <li>switch to credits any time</li>
              </ul>
            </div>
          </article>
          <article className="plan plan-feat">
            <div className="plan-art plan-art-mountains"></div>
            <div className="plan-body">
              <h3>hosted, managed ai</h3>
              <p className="plan-sub">no keys. works the moment you add it.</p>
              <p className="price price-ai">
                {"ai at cost "}
                <em>+ 20%</em> <span>$39/mo, includes $39 of credits each month.</span>
              </p>
              <AddToSlack className="btn btn-dark btn-block">add to slack</AddToSlack>
              <ul>
                <li>$39 of credits each month, reset monthly</li>
                <li>model cost +20%, shown on every task</li>
                <li>top-ups from $10, never expire</li>
                <li>spend limits per member</li>
              </ul>
            </div>
          </article>
        </div>
      </section>
      {/* steps */}
      <section className="sec">
        <h2 className="h-left">from slack to a working employee in a few minutes.</h2>
        <ol className="steps">
          <li className="st st-b">
            <span className="n">1</span>
            <h3>add carl to slack</h3>
            <p>one click to install him in your workspace.</p>
          </li>
          <li className="st st-y">
            <span className="n">2</span>
            <h3>pick your ai</h3>
            <p>use the credits in your plan, or paste your own key.</p>
          </li>
          <li className="st st-p">
            <span className="n">3</span>
            <h3>connect your tools</h3>
            <p>github, linear and any mcp server you use.</p>
          </li>
          <li className="st st-g">
            <span className="n">4</span>
            <h3>hand him something real</h3>
            <p>the thing you've been putting off. he asks before the scary stuff.</p>
          </li>
        </ol>
      </section>
      {/* faq */}
      <section className="sec faq-sec" id="faq">
        <div className="faq-l">
          <h2>questions.</h2>
          <p>
            {"stuck on something else? open an issue on "}
            <a href={REPO_URL}>github</a>.
          </p>
          <img className="px" src="/assets/px/carl-open.png?v=1" alt="" width="64" height="68" />
        </div>
        <div className="faq">
          <details>
            <summary>is carl really free?</summary>
            <p>
              self-hosted, yes, forever: free and open source. hosted carl is $39/mo per workspace,
              and that includes $39 of credits every month.
            </p>
          </details>
          <details>
            <summary>how is carl different from viktor?</summary>
            <p>
              same idea, an ai employee you tag in slack. viktor sells credits and doesn't show the
              model cost behind them. carl shows what every task costs in dollars and adds a flat
              20%, with spend limits per member. and carl is open source, so you can run him on your
              own servers for free.
            </p>
          </details>
          <details>
            <summary>what exactly do i pay on hosted carl?</summary>
            <p>
              $39/mo per workspace, which includes $39 of credits each month. included credits reset
              every month. each task costs what the ai and the coding server cost us + a flat 20%,
              shown on a receipt in the thread. top-ups start at $10 and never expire. or use your
              own key: $0 on top.
            </p>
          </details>
          <details>
            <summary>which ai does it use?</summary>
            <p>
              the one you pick. bring an anthropic key for claude, or an openrouter key for gemini
              and other models. or use credits on hosted carl for the latest chatgpt, claude and
              gemini models.
            </p>
          </details>
          <details>
            <summary>which tools can carl use?</summary>
            <p>
              github for code and pull requests with the coding add-on, + anything you connect
              through mcp, such as linear, tavily or your own server.
            </p>
          </details>
          <details>
            <summary>can carl change things without asking?</summary>
            <p>
              reading runs on its own so he stays fast. writes to your tools wait for a yes in
              slack, and deleting or sending outside messages always does. code changes go on his
              own branch as a pull request, and he can never merge or push to your main branch.
            </p>
          </details>
          <details>
            <summary>where does my data go? does it phone home?</summary>
            <p>
              self-hosted, it stays on your own cloudflare account, and the code is there to check.
              hosted, carl only sees what you give him access to in slack and your connected tools.
            </p>
          </details>
          <details>
            <summary>can i contribute?</summary>
            <p>please do. open an issue, or better, send a pull request.</p>
          </details>
        </div>
      </section>
      {/* final */}
      <section className="final">
        <div className="final-edge" aria-hidden="true"></div>
        <div className="final-sea scene-sea">
          <h2>
            {"meet your next "}
            <span className="nw">(open-source)</span>
            {" employee."}
          </h2>
          <p>add carl to slack today, or run him yourself for free.</p>
          <div className="cta">
            <AddToSlack className="btn btn-dark">
              <img
                className="slack"
                src="/assets/logos/slack.svg?v=1"
                alt=""
                width="17"
                height="17"
              />
              add to slack
            </AddToSlack>
            <a className="btn btn-white" href={REPO_URL}>
              <img src="/assets/logos/github.svg?v=1" alt="" width="17" height="17" />
              star on github
            </a>
          </div>
          <div className="sea-sprites" aria-hidden="true">
            <img className="px" src="/assets/px/coin.png?v=1" alt="" width="32" height="32" />
            <img className="px" src="/assets/px/calendar.png?v=1" alt="" width="40" height="40" />
            <img className="px" src="/assets/px/carl-open.png?v=1" alt="" width="80" height="85" />
            <img className="px" src="/assets/px/bug.png?v=1" alt="" width="40" height="40" />
            <img className="px" src="/assets/px/chart.png?v=1" alt="" width="56" height="33" />
          </div>
        </div>
      </section>
    </main>
  );
}
