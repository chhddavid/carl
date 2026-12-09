import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { servicesContext } from "../context.js";
import { authForm } from "../../src/auth-form.js";
import { DEPLOY_URL, REPO_URL, SUPPORT_URL as ISSUES_URL } from "../site.js";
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

const AGENT_PROMPT =
  "set up carl, the open-source ai coworker for slack, on my cloudflare account. follow the steps in https://hirecarl.com/start.md";

export const meta: Route.MetaFunction = () =>
  pageMeta({
    path: "/",
    title: "carl: the free, open-source viktor alternative for slack",
    description:
      "Carl is an AI coworker in your Slack and the free, open-source Viktor alternative. He fixes bugs, opens pull requests and runs scheduled tasks on your own AI key. Self-host free under Apache 2.0, or use the hosted version.",
    ogTitle: "carl: an ai coworker in your slack",
    ogDescription:
      "the free, open-source viktor alternative. runs on your own ai key. self-host free under apache 2.0.",
  });

export function loader({ request }: Route.LoaderArgs) {
  return { signInFailed: new URL(request.url).searchParams.get("error") === "signin" };
}

// Every Add to Slack button posts here: it starts Sign in with Slack, which returns to /app.
export function action({ request, context }: Route.ActionArgs) {
  return authForm(request, context.get(servicesContext)(), "signIn");
}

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
          <img src={`/assets/logos/${logo}.svg`} alt="" />
          {name}
        </span>
      ))}
      <span className="muted">more coming</span>
    </>
  );
}

function RafaAsks() {
  return (
    <>
      <p className="sk-who">
        rafa <time>9:02 am</time>
      </p>
      <p>
        <b className="sk-at">@carl</b> fix this bug:{" "}
        <span className="sk-link">github.com/acme/web/issues/214</span>
      </p>
    </>
  );
}

function CarlSays({ time, children }: { readonly time: string; readonly children: ReactNode }) {
  return (
    <div className="sk-msg">
      <span className="sk-av a-c">
        <img className="px" src="/assets/px/carl-open.png" alt="" width="24" height="26" />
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

  return (
    <main>
      {/* hero */}
      <section className="hero">
        <img
          className="px h1-carl-m"
          src="/assets/px/carl-open.png"
          alt=""
          width="64"
          height="68"
        />
        <h1>
          <span className="h1-a">an ai coworker in your slack.</span>{" "}
          <span className="h1-b">
            the <mark>free</mark>, <span className="nw">open-source</span> alternative to viktor.
          </span>
        </h1>
        <p className="lede">
          tag <b className="at-l">@carl</b> in a thread. he fixes bugs and opens the pull request,
          runs your routines and asks before anything risky.
        </p>
        <p className="trust">
          runs on{" "}
          <span className="chip-in">
            <img src="/assets/logos/claude.svg" alt="" width="15" height="15" />
            claude
          </span>
          ,{" "}
          <span className="chip-in">
            <img src="/assets/logos/openai.svg" alt="" width="15" height="15" />
            chatgpt
          </span>{" "}
          or{" "}
          <span className="chip-in">
            <img src="/assets/logos/gemini.svg" alt="" width="15" height="15" />
            gemini
          </span>
          . bring your own key, or use prepaid credits.
        </p>
        <div className="cta">
          <AddToSlack className="btn btn-dark">
            <img className="slack" src="/assets/logos/slack.svg" alt="" width="17" height="17" />{" "}
            add to slack
          </AddToSlack>{" "}
          <a className="btn btn-light" href={REPO_URL}>
            <img src="/assets/logos/github.svg" alt="" width="17" height="17" />
            star on github
            <b className="cnt" hidden={!stats.stars}>
              {stats.stars}
            </b>
          </a>
        </div>
        <p className="small">
          or self-host it in 1 step: <a href={DEPLOY_URL}>deploy to cloudflare</a>. free under
          apache 2.0.
        </p>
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
              </span>{" "}
              <span className="sk-arrows">
                <svg viewBox="0 0 16 16">
                  <path
                    d="M10 3 5 8l5 5"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.6"
                  ></path>
                </svg>
                <svg viewBox="0 0 16 16">
                  <path d="m6 3 5 5-5 5" fill="none" stroke="currentColor" strokeWidth="1.6"></path>
                </svg>
              </span>{" "}
              <span className="sk-search">
                <svg viewBox="0 0 16 16">
                  <circle
                    cx="7"
                    cy="7"
                    r="4.5"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.5"
                  ></circle>
                  <path d="m10.5 10.5 3 3" stroke="currentColor" strokeWidth="1.5"></path>
                </svg>
                search acme
              </span>{" "}
              <span className="sk-help">?</span>
            </div>
            <div className="sk-app">
              <nav className="sk-rail" aria-hidden="true">
                <span className="sk-ws-tile">A</span>{" "}
                <span className="sk-ri on">
                  <svg viewBox="0 0 20 20">
                    <path
                      d="M3 9.5 10 4l7 5.5V16a1 1 0 0 1-1 1h-3.5v-4.5h-5V17H4a1 1 0 0 1-1-1z"
                      fill="currentColor"
                    ></path>
                  </svg>
                  <em>home</em>
                </span>{" "}
                <span className="sk-ri">
                  <svg viewBox="0 0 20 20">
                    <path
                      d="M4 5h12v8H8l-4 3z"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.6"
                      strokeLinejoin="round"
                    ></path>
                  </svg>
                  <em>dms</em>
                </span>{" "}
                <span className="sk-ri">
                  <svg viewBox="0 0 20 20">
                    <path
                      d="M10 3a4.5 4.5 0 0 0-4.5 4.5V11L4 14h12l-1.5-3V7.5A4.5 4.5 0 0 0 10 3zM8 16a2 2 0 0 0 4 0"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.6"
                    ></path>
                  </svg>
                  <em>activity</em>
                </span>{" "}
                <span className="sk-ri">
                  <svg viewBox="0 0 20 20">
                    <circle cx="5" cy="10" r="1.6" fill="currentColor"></circle>
                    <circle cx="10" cy="10" r="1.6" fill="currentColor"></circle>
                    <circle cx="15" cy="10" r="1.6" fill="currentColor"></circle>
                  </svg>
                  <em>more</em>
                </span>
              </nav>
              <aside className="sk-side">
                <p className="sk-ws">
                  acme{" "}
                  <svg viewBox="0 0 12 12">
                    <path
                      d="m3 4.5 3 3 3-3"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.5"
                    ></path>
                  </svg>
                </p>
                <p className="sk-i">
                  <svg viewBox="0 0 16 16">
                    <path
                      d="M3 4h10v6H6l-3 2.5z"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.4"
                    ></path>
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
                    ></path>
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
                    ></path>
                  </svg>
                  drafts &amp; sent
                </p>
                <p className="sk-h">channels</p>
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
                <p className="sk-h">direct messages</p>
                <p className="sk-i">
                  <span className="sk-mini a-r">R</span>rafa
                </p>
                <p className="sk-i">
                  <span className="sk-mini a-j">J</span>juno
                </p>
                <p className="sk-h">apps</p>
                <p className="sk-i bold">
                  <span className="sk-mini a-c">
                    <img
                      className="px"
                      src="/assets/px/carl-open.png"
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
                    <span className="hash">#</span> eng{" "}
                    <svg viewBox="0 0 12 12">
                      <path
                        d="m3 4.5 3 3 3-3"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.5"
                      ></path>
                    </svg>
                  </p>
                  <span className="sk-members">
                    <i className="a-r">R</i>
                    <i className="a-j">J</i>
                    <i className="a-c">
                      <img
                        className="px"
                        src="/assets/px/carl-open.png"
                        alt=""
                        width="12"
                        height="13"
                      />
                    </i>
                    12
                  </span>
                </header>
                <div className="sk-tabs">
                  <span className="on">messages</span>
                  <span>files</span>
                  <span>pins</span>
                </div>
                <div className="sk-feed">
                  <p className="sk-day">
                    <span>today</span>
                  </p>
                  <div className="sk-msg">
                    <span className="sk-av a-j">J</span>
                    <div>
                      <p className="sk-who">
                        juno <time>8:51 am</time>
                      </p>
                      <p>pricing page deploy is out</p>
                      <p className="sk-reacts">
                        <span>🎉 3</span>
                      </p>
                    </div>
                  </div>
                  <div className="sk-msg">
                    <span className="sk-av a-r">R</span>
                    <div>
                      <RafaAsks />
                      <p className="sk-reacts">
                        <span className="me">👀 2</span>
                      </p>
                      <p className="sk-replies">
                        <i className="a-c">
                          <img
                            className="px"
                            src="/assets/px/carl-open.png"
                            alt=""
                            width="12"
                            height="13"
                          />
                        </i>
                        <b>2 replies</b>
                        <span>last reply today at 9:07 am</span>
                      </p>
                    </div>
                  </div>
                </div>
                <div className="sk-compose sk-compose-s">
                  <p className="ph">message #eng</p>
                </div>
              </section>
              <section className="sk-thread">
                <header className="sk-head">
                  <p className="sk-title">
                    thread <span className="sk-sub"># eng</span>
                  </p>
                  <span className="sk-x">&times;</span>
                </header>
                <div className="sk-feed">
                  <div className="sk-msg">
                    <span className="sk-av a-r">R</span>
                    <div>
                      <RafaAsks />
                    </div>
                  </div>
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
                        <b className="add">+12</b> <b className="del">&minus;4</b>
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
                        <img src="/assets/logos/github.svg" alt="" width="14" height="14" />
                        github
                      </p>
                      <p className="sk-u-t">fix safari checkout click handler #482</p>
                      <p className="sk-u-m">
                        acme/web &middot; 2 files changed &middot; github.com/acme/web/pull/482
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
                          ></circle>
                          <circle cx="7" cy="9" r=".9" fill="currentColor"></circle>
                          <circle cx="11" cy="9" r=".9" fill="currentColor"></circle>
                          <path
                            d="M6.8 11.6a2.6 2.6 0 0 0 4.4 0"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="1.3"
                          ></path>
                          <path d="M16 2v4M14 4h4" stroke="currentColor" strokeWidth="1.4"></path>
                        </svg>
                      </span>
                    </p>
                    <p className="sk-ctx">this task cost $0.09</p>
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
                      ></path>
                    </svg>
                    <span className="sep"></span>
                    <svg viewBox="0 0 16 16">
                      <path
                        d="M6 4h8M6 8h8M6 12h8M2.5 4h1M2.5 8h1M2.5 12h1"
                        stroke="currentColor"
                        strokeWidth="1.3"
                      ></path>
                    </svg>
                    <span className="sep"></span>
                    <svg viewBox="0 0 16 16">
                      <path
                        d="M5.5 4 2 8l3.5 4M10.5 4 14 8l-3.5 4"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.3"
                      ></path>
                    </svg>
                  </div>
                  <p className="ph">reply</p>
                  <div className="sk-tool sk-tool-b">
                    <span className="plus">+</span>
                    <span>Aa</span>
                    <span>@</span>
                    <span className="sk-send">
                      <svg viewBox="0 0 16 16">
                        <path d="M2 8 14 2.5 11 14 8 9.5z" fill="currentColor"></path>
                      </svg>
                    </span>
                  </div>
                </div>
              </section>
            </div>
          </div>
        </div>
        <p className="sk-cap">
          the flow that works today: tag carl on a github issue. he finds the cause, fixes it on his
          own branch, runs the tests and posts the pull request. he can never merge it, a human
          does.
        </p>
        <p className="star-cta">
          <img className="px" src="/assets/px/coin.png" alt="" width="18" height="18" /> if carl is
          useful, <a href={REPO_URL}>star the repo</a>. it helps other teams find him.
        </p>
      </div>
      {/* price anchor */}
      <section className="anchor" aria-label="price compared with viktor">
        <p className="anchor-v">
          viktor team plan: <s>$100 a month</s>
        </p>
        <p className="anchor-c">
          carl, self-hosted: <mark>$0</mark> <span>plus your own ai bill</span>
        </p>
      </section>
      {/* works with */}
      <div className="works">
        <span className="works-l">works with</span>{" "}
        <span className="logo">
          <img src="/assets/logos/claude.svg" alt="" width="20" height="20" />
          claude
        </span>{" "}
        <span className="logo">
          <img src="/assets/logos/openai.svg" alt="" width="20" height="20" />
          chatgpt
        </span>{" "}
        <span className="logo">
          <img src="/assets/logos/gemini.svg" alt="" width="20" height="20" />
          gemini
        </span>{" "}
        <span className="logo">
          <img src="/assets/logos/openrouter.svg" alt="" width="20" height="20" />
          openrouter
        </span>{" "}
        <span className="logo">
          <img src="/assets/logos/slack.svg" alt="" width="20" height="20" />
          slack
        </span>{" "}
        <span className="logo">
          <img src="/assets/logos/github.svg" alt="" width="20" height="20" />
          github
        </span>{" "}
        <span className="logo">
          <img src="/assets/logos/linear.svg" alt="" width="20" height="20" />
          linear
        </span>{" "}
        <span className="logo">
          <img src="/assets/logos/mcp.svg" alt="" width="20" height="20" />
          any mcp tool
        </span>{" "}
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
                src="/assets/video/carl-demo.mp4"
                poster="/assets/video/carl-demo-poster.jpg"
                autoPlay
                muted
                loop
                playsInline
                preload="metadata"
                aria-label="30 second demo of carl in slack"
              ></video>{" "}
              <button className="snd" type="button" aria-pressed={!muted} onClick={toggleSound}>
                {muted ? "sound on" : "sound off"}
              </button>
            </div>
            <img
              className="px stage-carl"
              src="/assets/px/carl-open.png"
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
          @ carl <img className="px ic" src="/assets/px/chart.png" alt="" width="46" height="27" />{" "}
          with what you need. he does the work with your{" "}
          <span className="nw">
            tools <img className="px ic" src="/assets/px/mail.png" alt="" width="40" height="28" />
          </span>{" "}
          and asks before the scary{" "}
          <span className="nw">
            stuff <img className="px ic" src="/assets/px/bug.png" alt="" width="34" height="34" />.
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
            </div>
            <ul className="jobs">
              <li>
                <img className="px" src="/assets/px/bug.png" alt="" width="26" height="26" />
                <div>
                  <b>bugs</b>
                  <span>give him a github issue, get back a pull request</span>
                </div>
              </li>
              <li>
                <img className="px" src="/assets/px/calendar.png" alt="" width="26" height="26" />
                <div>
                  <b>routines</b>
                  <span>reminders and recurring posts, on your schedule</span>
                </div>
              </li>
              <li>
                <img className="px" src="/assets/px/chart.png" alt="" width="34" height="20" />
                <div>
                  <b>linear summaries</b>
                  <span>what happened this week, in plain text</span>
                </div>
              </li>
              <li>
                <img className="px" src="/assets/px/mail.png" alt="" width="30" height="21" />
                <div>
                  <b>notes to action items</b>
                  <span>paste your notes, get owners and due dates</span>
                </div>
              </li>
              <li>
                <img className="px" src="/assets/px/carl-open.png" alt="" width="24" height="26" />
                <div>
                  <b>research</b>
                  <span>web research with sources, as a csv table</span>
                </div>
              </li>
              <li>
                <img className="px" src="/assets/px/coin.png" alt="" width="22" height="22" />
                <div>
                  <b>approvals and limits</b>
                  <span>asks before writing to your tools, stops at your spend cap</span>
                </div>
              </li>
            </ul>
          </div>
        </div>
      </section>
      {/* carl vs viktor */}
      <section className="sec" id="compare">
        <div className="split">
          <h2>why carl instead of viktor.</h2>
          <p>
            same idea: an ai coworker you tag in a thread. the difference is who owns the code,
            where it runs, and how the bill works.
          </p>
        </div>
        <div className="vs" role="table" aria-label="carl compared with viktor">
          <div className="vs-row vs-head" role="row">
            <span role="columnheader"></span>
            <span role="columnheader" className="vs-carl">
              <img className="px" src="/assets/px/carl-open.png" alt="" width="20" height="21" />{" "}
              carl
            </span>
            <span role="columnheader">viktor</span>
          </div>
          <div className="vs-row" role="row">
            <span role="rowheader">open source</span>
            <span className="yes" role="cell">
              yes, apache 2.0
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
            <span role="rowheader">how you pay</span>
            <span role="cell">model cost plus 20%, or your own key</span>
            <span role="cell">credits. team plan is $100 a month for 40,000 shared credits</span>
          </div>
          <div className="vs-row" role="row">
            <span role="rowheader">cost of a task</span>
            <span role="cell">shown in dollars on every task</span>
            <span role="cell">quick tasks 100 to 300 credits, complex workflows 500 to 1,500</span>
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
                <img src="/assets/logos/slack.svg" alt="" width="15" height="15" />
                slack
              </span>
            </span>
            <span role="cell">slack, teams, discord and web</span>
          </div>
          <div className="vs-row" role="row">
            <span role="rowheader">tools</span>
            <span role="cell">
              <span className="in-logo">
                <img src="/assets/logos/github.svg" alt="" width="15" height="15" />
                github
              </span>{" "}
              and any mcp server
            </span>
            <span role="cell">9,800+ tools listed</span>
          </div>
        </div>
        <p className="vs-src">
          viktor facts from viktor.com and viktor.com/pricing, checked 8 december 2026. "not listed"
          means we could not find it on those pages.
        </p>
      </section>
      {/* features grid */}
      <section className="sec">
        <div className="split">
          <h2>one coworker. all your tools.</h2>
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
                  <span>$</span> pnpm test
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
            <div className="ui">
              <div className="bubble">
                every monday at 9, post a reminder to share last week's wins
              </div>
              <div className="rt">
                <img className="px" src="/assets/px/chart.png" alt="" width="22" height="13" />
                <div>
                  <b>monday wins and priorities</b>
                  <span>every monday at 9:00</span>
                </div>
                <i className="tog on"></i>
              </div>
              <div className="rt">
                <img src="/assets/logos/linear.svg" alt="" width="16" height="16" />
                <div>
                  <b>weekly linear summary</b>
                  <span>every friday at 16:00</span>
                </div>
                <i className="tog on"></i>
              </div>
              <div className="rt">
                <img className="px" src="/assets/px/mail.png" alt="" width="20" height="14" />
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
                carl's notes on acme <span>9 so far</span>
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
                  <img className="px" src="/assets/px/calendar.png" alt="" width="16" height="16" />{" "}
                  carl wants to <b>create a scheduled task</b>
                </p>
                <div className="mail">
                  every monday at 9:00 in #general
                  <br />
                  post a reminder to share last week's wins and this week's priorities.
                </div>
                <p className="ask-reply">
                  reply <b>confirm</b> in the thread to create it.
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
            <div className="ui">
              <div className="lim">
                <b>rafa</b>
                <div className="bar">
                  <i className="w-42"></i>
                </div>
                <span>$8.40 / $20</span>
              </div>
              <div className="lim">
                <b>juno</b>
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
        <img className="px" src="/assets/px/carl-open.png" alt="" width="64" height="68" />
        <div>
          <p className="tools-h">and he plugs into your stack through mcp.</p>
          <div className="tool-chips">
            <span>
              <img src="/assets/logos/github.svg" alt="" width="16" height="16" />
              github
            </span>{" "}
            <span>
              <img src="/assets/logos/linear.svg" alt="" width="16" height="16" />
              linear
            </span>{" "}
            <span>
              <i className="logo-t" aria-hidden="true">
                t
              </i>
              tavily
            </span>{" "}
            <span className="muted">
              <img src="/assets/logos/mcp.svg" alt="" width="16" height="16" />+ any mcp server
            </span>
          </div>
        </div>
      </section>
      {/* models marquee */}
      <section className="sec">
        <h2 className="h-left">bring the ai you already pay for.</h2>
        <div className="tape" aria-hidden="true">
          <div className="tape-track">
            <ModelNames /> <ModelNames />
          </div>
        </div>
        <div className="cols3">
          <p>
            paste your anthropic key, or an openrouter key for gemini and more. your provider bills
            you directly, we take nothing.
          </p>
          <p>
            or skip the keys and top up credits for claude, chatgpt or gemini. you pay model cost
            plus 20%, and see the price of every task.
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
            apache 2.0. read the code, fork it, run it on your own cloudflare account, or send a
            pull request. carl is in pre-release, so it is a good time to shape him.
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
            <p className="open-h">self-host in 1 step</p>
            <a className="btn btn-dark" href={DEPLOY_URL}>
              deploy to cloudflare
            </a>
            <p className="open-h open-h2">or paste this into your ai agent</p>
            <div className="prompt">
              <code id="agent-prompt">{AGENT_PROMPT}</code>{" "}
              <button className="copy" type="button" onClick={copyPrompt}>
                {copied ? "copied" : "copy"}
              </button>
            </div>
            <div className="open-links">
              <a href={REPO_URL}>read the code</a>
              <a href={ISSUES_URL}>open an issue</a>
              <a href="https://github.com/chhddavid/carl/blob/main/CONTRIBUTING.md">contribute</a>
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
          <li>apache 2.0, fork it</li>
        </ul>
      </section>
      {/* plans */}
      <section className="sec">
        <div className="split">
          <h2>start free. go hosted when you want.</h2>
          <p>same carl in every plan. move between them whenever you like.</p>
        </div>
        <div className="plans">
          <article className="plan">
            <div className="plan-art plan-art-sky"></div>
            <div className="plan-body">
              <h3>self-host</h3>
              <p className="plan-sub">on your own servers.</p>
              <p className="price">
                $0 <span>forever. your own ai key.</span>
              </p>
              <a className="btn btn-light btn-block" href={REPO_URL}>
                get the code
              </a>
              <ul>
                <li>every feature</li>
                <li>your data stays with you</li>
                <li>claude or openrouter models</li>
                <li>apache 2.0 licence</li>
              </ul>
            </div>
          </article>
          <article className="plan">
            <div className="plan-art plan-art-hills"></div>
            <div className="plan-body">
              <h3>hosted, your key</h3>
              <p className="plan-sub">we run carl, you pick the model.</p>
              <p className="price">
                your key <span>your provider bills you.</span>
              </p>
              <AddToSlack className="btn btn-light btn-block">add to slack</AddToSlack>
              <ul>
                <li>add to slack in minutes</li>
                <li>spend limits per member</li>
                <li>updates arrive on their own</li>
                <li>switch to credits any time</li>
              </ul>
            </div>
          </article>
          <article className="plan">
            <div className="plan-art plan-art-mountains"></div>
            <div className="plan-body">
              <h3>hosted, managed ai</h3>
              <p className="plan-sub">no keys, prepaid credits.</p>
              <p className="price">
                cost +20% <span>no seats, no subscription.</span>
              </p>
              <AddToSlack className="btn btn-dark btn-block">add to slack</AddToSlack>
              <ul>
                <li>top up, use as you go</li>
                <li>price shown on every task</li>
                <li>hard spend limits per member</li>
                <li>no surprise invoices</li>
              </ul>
            </div>
          </article>
        </div>
      </section>
      {/* steps */}
      <section className="sec">
        <h2 className="h-left">from slack to a working coworker in a few minutes.</h2>
        <ol className="steps">
          <li className="st st-b">
            <span className="n">1</span>
            <h3>add carl to slack</h3>
            <p>one click to install him in your workspace.</p>
          </li>
          <li className="st st-y">
            <span className="n">2</span>
            <h3>pick your ai</h3>
            <p>paste your own key, or top up credits.</p>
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
            stuck on something else? open an issue on <a href={REPO_URL}>github</a>.
          </p>
          <img className="px" src="/assets/px/carl-open.png" alt="" width="64" height="68" />
        </div>
        <div className="faq">
          <details>
            <summary>is carl really free?</summary>
            <p>
              self-hosted, yes, forever, under apache 2.0. hosted with your own key, your ai
              provider bills you directly. hosted with managed ai, you pay model cost plus 20% from
              prepaid credits.
            </p>
          </details>
          <details>
            <summary>how is carl different from viktor?</summary>
            <p>
              same idea, an ai coworker you tag in slack. carl is open source, you can run him on
              your own servers, and the cost of every task is shown up front, with spend limits per
              member.
            </p>
          </details>
          <details>
            <summary>which ai does it use?</summary>
            <p>
              the one you pick. bring an anthropic key for claude, or an openrouter key for gemini
              and other models. or use prepaid credits on hosted carl for the latest chatgpt, claude
              and gemini models.
            </p>
          </details>
          <details>
            <summary>which tools can carl use?</summary>
            <p>
              github for code and pull requests, with the coding add-on, plus anything you connect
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
          <h2>meet your next coworker.</h2>
          <p>add carl to slack today, or run him yourself for free.</p>
          <div className="cta">
            <AddToSlack className="btn btn-dark">
              <img className="slack" src="/assets/logos/slack.svg" alt="" width="17" height="17" />
              add to slack
            </AddToSlack>{" "}
            <a className="btn btn-white" href={REPO_URL}>
              <img src="/assets/logos/github.svg" alt="" width="17" height="17" />
              star on github
            </a>
          </div>
          <div className="sea-sprites" aria-hidden="true">
            <img className="px" src="/assets/px/coin.png" alt="" width="32" height="32" />{" "}
            <img className="px" src="/assets/px/calendar.png" alt="" width="40" height="40" />{" "}
            <img className="px" src="/assets/px/carl-open.png" alt="" width="80" height="85" />{" "}
            <img className="px" src="/assets/px/bug.png" alt="" width="40" height="40" />{" "}
            <img className="px" src="/assets/px/chart.png" alt="" width="56" height="33" />
          </div>
        </div>
      </section>
    </main>
  );
}
