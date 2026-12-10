import {
  CREDIT_PACKS,
  MAXIMUM_TOP_UP,
  MINIMUM_TOP_UP,
  PLAN_INCLUDED_CREDITS,
  PLAN_PRICE,
} from "@carl/config";
import { formatUsd, microUsd } from "@carl/core";
import type { MicroUsd } from "@carl/core";
import { useEffect, useState } from "react";
import { useSearchParams } from "react-router";
import type { ShouldRevalidateFunctionArgs } from "react-router";
import { authForm } from "../../src/auth-form.js";
import { billingCountries } from "../../src/billing-country.js";
import { balanceUsd } from "../../src/money-format.js";
import { appPage } from "../../src/page-data.js";
import { servicesContext } from "../context.js";
import type { Route } from "./+types/dashboard.js";

const wholeDollars = (amount: number) => formatUsd(microUsd(amount)).replace(/\.00$/, "");

/** A balance to the cent, rounded down; the exact amount shows on hover. */
function Balance({ amount }: { amount: MicroUsd }) {
  return <span title={formatUsd(amount)}>{balanceUsd(amount)}</span>;
}

const errors = {
  "not-allowed": "You do not have permission for this action.",
  region: "Carl credits are not available in your region.",
  "plan-unavailable": "The plan cannot be started yet. Try again soon.",
  "plan-active": "This organization already has an active plan.",
  "slack-state": "This Slack connection request expired or is invalid. Try again.",
  "slack-denied": "Slack connection cancelled.",
  "slack-oauth": "Could not connect to Slack. Try again.",
  "slack-conflict": "This Slack workspace is already connected to another organization.",
  "github-state": "This GitHub connection request expired or is invalid. Try again.",
  "github-denied": "GitHub connection cancelled.",
  "github-oauth": "Could not connect to GitHub. Try again.",
  "github-conflict": "This GitHub installation is already connected to another organization.",
  "github-none": "No matching installation is accessible to your GitHub account.",
  "github-not-admin": "Ask a GitHub organization owner to link this installation.",
  amount: `Enter a whole dollar amount from ${wholeDollars(MINIMUM_TOP_UP)} to ${wholeDollars(MAXIMUM_TOP_UP)}.`,
  "auto-top-up-card": "Buy a credit pack once to save a card, then turn on auto top-up.",
  "auto-top-up-invalid":
    "Use whole dollars. Each top-up must be at least the threshold, and the monthly limit at least one top-up.",
};

const stopReasons = {
  declined: "Auto top-up turned off because your card was declined.",
  needs_authentication: "Auto top-up turned off because your bank asked to confirm the payment.",
  card_unavailable: "Auto top-up turned off because your saved card can no longer be charged.",
  blocked_region: "Auto top-up turned off: Carl credits are not available in your billing region.",
  unconfirmed: "Auto top-up turned off because Stripe never confirmed the last charge.",
  payment_reversed: "Auto top-up turned off because a payment was refunded or disputed.",
};

const renewalDate = (milliseconds: number) =>
  new Date(milliseconds).toLocaleDateString("en-US", {
    timeZone: "UTC",
    year: "numeric",
    month: "short",
    day: "numeric",
  });

const cardName = (brand: string | null) =>
  brand ? brand.charAt(0).toUpperCase() + brand.slice(1) : "card";

export function loader({ request, context }: Route.LoaderArgs) {
  return appPage(request, context.get(servicesContext)());
}

export function action({ request, context }: Route.ActionArgs) {
  return authForm(request, context.get(servicesContext)(), "signOut");
}

function SetupChecklist({
  workspaces,
  canInstall,
  plan,
  planAvailable,
  github,
  ownKey,
}: NonNullable<Route.ComponentProps["loaderData"]["active"]>) {
  const hasSlack = workspaces.length > 0;
  const hasPlan = plan.state === "active";
  const steps = [
    {
      title: "Add Carl to Slack",
      done: hasSlack,
      href: canInstall ? "/slack/install" : undefined,
      action: hasSlack ? "Add another workspace" : "Add to Slack",
      detail: !hasSlack && !canInstall ? "An organization owner or admin can add Carl." : undefined,
      slackConsent: true,
    },
    {
      title: "Start your plan",
      done: hasPlan,
      href: hasSlack && canInstall && planAvailable && !hasPlan ? "#plan" : undefined,
      action: "Start the plan",
      // On its own key a workspace gets no monthly credits, so none are promised here.
      detail: ownKey
        ? `${wholeDollars(PLAN_PRICE)} a month. Carl starts working once it is paid.`
        : `${wholeDollars(PLAN_PRICE)} a month, with ${wholeDollars(PLAN_INCLUDED_CREDITS)} of credits included. Carl starts working once it is paid.`,
    },
    {
      title: "Connect GitHub (optional)",
      done: Boolean(github?.length),
      href: github && canInstall ? "/github/install" : undefined,
      action: "Install GitHub App",
      detail: github
        ? "Let Carl open pull requests from Slack."
        : "GitHub is currently unavailable.",
    },
  ];
  const next = steps.find((step) => !step.done && step.href);
  return (
    <section className="card" aria-labelledby="setup-title">
      <h2 id="setup-title">Set up Carl</h2>
      <ol className="setup-steps">
        {steps.map((step) => (
          <li key={step.title} aria-current={step === next ? "step" : undefined}>
            <div className="card-head">
              <div>
                <h3>{step.title}</h3>
                {step.detail && <p className="fine">{step.detail}</p>}
              </div>
              {step.done ? (
                <span className="step-done">
                  <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
                    <path
                      d="M3.5 8.5l3 3 6-7"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                  <span className="sr-only">Done</span>
                </span>
              ) : (
                <span className="fine">{step === next ? "Next" : "To do"}</span>
              )}
            </div>
            {step.href && step.slackConsent && (
              <form method="post" action={step.href}>
                <button
                  className={`btn ${step === next ? "accent" : "ghost"}`}
                  name="channel_learning"
                  value="allow"
                  type="submit"
                >
                  {step.action}
                </button>
              </form>
            )}
            {step.href && !step.slackConsent && (
              <a className={`btn ${step === next ? "accent" : "ghost"}`} href={step.href}>
                {step.action}
              </a>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}

type ActiveOrg = NonNullable<Route.ComponentProps["loaderData"]["active"]>;

/** After Slack: the services Carl can work in, one click each, as in Slack's `@Carl connect`. */
function ConnectTools({ workspaces }: Pick<ActiveOrg, "workspaces">) {
  if (!workspaces.length) return null;
  return (
    <section className="card" aria-labelledby="tools-title">
      <div className="card-head">
        <h2 id="tools-title">Connect your tools</h2>
        <a className="btn ghost" href="/app/connections">
          Browse connections
        </a>
      </div>
      <p className="fine">
        Connect Linear, web search or any MCP server. Carl reads from them when your team asks, and
        asks before changing anything.
      </p>
    </section>
  );
}

function Plan({
  plan,
  planAvailable,
  canInstall,
  ownKey,
  paying,
}: Pick<ActiveOrg, "plan" | "planAvailable" | "canInstall" | "ownKey"> & {
  /** Back from a paid Checkout whose webhook has not arrived: no second Start button. */
  readonly paying: boolean;
}) {
  const { state, status, periodEnd, cancelsAtPeriodEnd } = plan;
  const date = periodEnd === null ? undefined : renewalDate(periodEnd);
  let summary = ownKey
    ? `${wholeDollars(PLAN_PRICE)} a month per workspace.`
    : `${wholeDollars(PLAN_PRICE)} a month per workspace. ${wholeDollars(PLAN_INCLUDED_CREDITS)} of credits are included each month.`;
  if (state === "active") {
    summary = cancelsAtPeriodEnd
      ? `Cancelled. Carl keeps working until ${date ?? "the end of the month"}.`
      : `Renews on ${date ?? "the next billing date"}.`;
  } else if (state === "inactive") {
    summary =
      status === "blocked_region"
        ? "The plan is not available in your billing region."
        : "The plan has ended, so Carl is paused. Your purchased credits are kept.";
  }
  return (
    <section id="plan" className="card" aria-labelledby="plan-title">
      <div className="card-head">
        <h2 id="plan-title" className="eyebrow">
          Plan
        </h2>
        <span className={`plan-status ${state}`}>
          {state === "active"
            ? cancelsAtPeriodEnd
              ? "Ending"
              : "Active"
            : state === "inactive"
              ? "Paused"
              : "Not started"}
        </span>
      </div>
      <p className="plan-summary">{summary}</p>
      {status === "past_due" && (
        <p className="alert danger" role="status">
          The last payment failed. Stripe is retrying it, and Carl keeps working meanwhile.
        </p>
      )}
      {canInstall && state !== "active" && planAvailable && !paying && (
        <form method="post" action="/billing/plan/checkout">
          <BillingCountry />
          <button className="btn accent" type="submit">
            {state === "none" ? "Start the plan" : "Start the plan again"}
          </button>
        </form>
      )}
      {canInstall && state !== "none" && (
        <form method="post" action="/billing/plan/portal">
          <button className="btn ghost" type="submit">
            Manage plan
          </button>
        </form>
      )}
      {!canInstall && state !== "active" && (
        <p className="fine">An organization owner or admin can start the plan.</p>
      )}
    </section>
  );
}

const countryNames = new Intl.DisplayNames(["en"], { type: "region" });
const countryOptions = billingCountries
  .map((code) => ({ code, name: countryNames.of(code) ?? code }))
  .sort((a, b) => a.name.localeCompare(b.name, "en"));

function BillingCountry() {
  return (
    <label className="billing-country">
      Billing country
      <select name="billingCountry" autoComplete="billing country" defaultValue="" required>
        <option value="" disabled>
          Country
        </option>
        {countryOptions.map(({ code, name }) => (
          <option key={code} value={code}>
            {name}
          </option>
        ))}
      </select>
    </label>
  );
}

function PackPicker() {
  const [custom, setCustom] = useState(false);
  return (
    <>
      <form method="post" action="/billing/checkout">
        <BillingCountry />
        <div className="packs">
          {CREDIT_PACKS.map((pack) => (
            <button key={pack} className="btn ghost" name="pack" value={pack} type="submit">
              Add {formatUsd(pack).replace(/\.00$/, "")}
            </button>
          ))}
          <button
            className="btn ghost"
            type="button"
            aria-expanded={custom}
            aria-controls="custom-amount"
            onClick={() => {
              setCustom(true);
            }}
          >
            Other amount
          </button>
        </div>
      </form>
      {custom && (
        <form method="post" action="/billing/checkout" id="custom-amount" className="custom-amount">
          <BillingCountry />
          <label htmlFor="custom-amount-input">Amount</label>
          <div className="custom-row">
            <span className="dollar">
              $
              <input
                autoFocus
                id="custom-amount-input"
                type="number"
                name="amount"
                inputMode="numeric"
                min={Number(MINIMUM_TOP_UP) / 1_000_000}
                max={Number(MAXIMUM_TOP_UP) / 1_000_000}
                step={1}
                required
                placeholder="35"
              />
            </span>
            <button className="btn accent" type="submit">
              Add credits
            </button>
          </div>
          <p className="fine">
            Whole dollars, {wholeDollars(MINIMUM_TOP_UP)} to {wholeDollars(MAXIMUM_TOP_UP)}.
          </p>
        </form>
      )}
    </>
  );
}

function AutoTopUp({ autoTopUp, canInstall }: Pick<ActiveOrg, "autoTopUp" | "canInstall">) {
  const { card, enabled, stoppedReason, chargedThisMonth, monthlyCap } = autoTopUp;
  const [checked, setChecked] = useState(enabled);
  const fields = [
    { name: "threshold", label: "When the balance falls below", value: autoTopUp.threshold },
    { name: "amount", label: "Add", value: autoTopUp.amount },
    { name: "monthlyCap", label: "Monthly limit", value: monthlyCap },
  ];
  const turningOff = enabled && !checked;
  return (
    <div id="auto-top-up" className="auto-top-up-block">
      {stoppedReason && (
        <p className="alert danger" role="status">
          {stopReasons[stoppedReason]} Add credits above, then turn it back on.
        </p>
      )}
      {canInstall ? (
        <form method="post" action="/billing/auto-top-up" className="auto-top-up">
          <label className="switch">
            <input
              type="checkbox"
              name="enabled"
              checked={checked}
              onChange={() => {
                setChecked((value) => !value);
              }}
            />
            <span>Top up automatically when credits run low</span>
          </label>
          <div className="auto-options" hidden={!checked}>
            <p className="fine">
              {card
                ? `Charges your saved ${cardName(card.brand)} ending ${card.last4 ?? "----"}. ${wholeDollars(chargedThisMonth)} of ${wholeDollars(monthlyCap)} used this month.`
                : "Buy a credit pack once to save your card. Auto top-up then charges it."}
            </p>
            <div className="amounts">
              {fields.map(({ name, label, value }) => (
                <label key={name} className="amount">
                  <span className="fine">{label}</span>
                  <span className="dollar">
                    $
                    <input
                      type="number"
                      name={name}
                      inputMode="numeric"
                      min={1}
                      step={1}
                      required
                      defaultValue={wholeDollars(value).slice(1)}
                    />
                  </span>
                </label>
              ))}
            </div>
            <div className="row">
              <button className="btn ghost" type="submit" disabled={!card}>
                Save auto top-up
              </button>
              {card && (
                <button
                  className="btn ghost"
                  type="submit"
                  formAction="/billing/card/remove"
                  formNoValidate
                >
                  Remove card
                </button>
              )}
            </div>
          </div>
          {turningOff && (
            <div className="auto-confirm" role="alert">
              <p className="fine">Turn off auto top-up? Carl stops when the balance runs out.</p>
              <div className="row">
                <button className="btn ghost" type="submit" formNoValidate>
                  Turn off
                </button>
                <button
                  className="btn ghost"
                  type="button"
                  onClick={() => {
                    setChecked(true);
                  }}
                >
                  Keep on
                </button>
              </div>
            </div>
          )}
        </form>
      ) : (
        <p className="fine">An organization owner or admin can change auto top-up.</p>
      )}
    </div>
  );
}

function AddCredits({
  autoTopUp,
  canInstall,
  heading = true,
}: Pick<ActiveOrg, "autoTopUp" | "canInstall"> & { readonly heading?: boolean }) {
  return (
    <>
      {heading && <h3 className="subhead">Add credits</h3>}
      <p className="fine">Top-ups start at {wholeDollars(MINIMUM_TOP_UP)}.</p>
      <PackPicker />
      <AutoTopUp autoTopUp={autoTopUp} canInstall={canInstall} />
    </>
  );
}

/**
 * On its own key the workspace pays its AI provider and nothing on top, so this reads as that,
 * not as a credits shop. Keys and the model live in Slack. Credits it bought stay in its balance,
 * and top-ups stay one click away for paid tools and server time past the daily cap.
 */
function OwnKey({
  credits,
  autoTopUp,
  canInstall,
}: Pick<ActiveOrg, "credits" | "autoTopUp" | "canInstall">) {
  return (
    <section id="credits" className="card" aria-labelledby="balance-title">
      <div className="card-head">
        <h2 id="balance-title" className="eyebrow">
          AI and billing
        </h2>
        <a className="linkbtn" href="/app/usage">
          Usage history
        </a>
      </div>
      <p className="mode" data-mode="own-key">
        on your own key: $0 on top of your ai bill
      </p>
      <p className="plan-summary">Keys and the model are managed in Carl's App Home in Slack.</p>
      {credits.purchased > 0 && (
        <p className="fine">
          Credits you already bought stay in your balance: <Balance amount={credits.purchased} />.
        </p>
      )}
      <details className="more-credits">
        <summary className="linkbtn">Add credits</summary>
        <AddCredits autoTopUp={autoTopUp} canInstall={canInstall} heading={false} />
      </details>
    </section>
  );
}

/** Keep the banner on screen when only its query params are cleared. */
export function shouldRevalidate({
  currentUrl,
  nextUrl,
  formMethod,
  defaultShouldRevalidate,
}: ShouldRevalidateFunctionArgs) {
  const clearedParams =
    !formMethod && currentUrl.pathname === nextUrl.pathname && nextUrl.search === "";
  return clearedParams ? false : defaultShouldRevalidate;
}

export default function Dashboard({ loaderData }: Route.ComponentProps) {
  const { active, checkout, plan, autotopup, error, installed, github, slackUrl } = loaderData;
  // Banners are one-time feedback: drop their query params so a reload doesn't show them again.
  const [searchParams, setSearchParams] = useSearchParams();
  useEffect(() => {
    if (searchParams.size > 0) setSearchParams({}, { replace: true, preventScrollReset: true });
  }, [searchParams, setSearchParams]);
  return (
    <>
      <title>Credits and workspaces | Carl</title>
      <div className="card-head">
        <h1>Credits and workspaces</h1>
        <form method="post">
          <button type="submit" className="linkbtn">
            Sign out
          </button>
        </form>
      </div>
      {checkout === "success" && (
        <p className="alert ok" role="status">
          Payment received. Credits will appear once Stripe confirms the payment.
        </p>
      )}
      {autotopup && (
        <p className="alert ok" role="status">
          {autotopup === "card-removed"
            ? "Card removed. Auto top-up is off until you buy a credit pack again."
            : "Auto top-up settings saved."}
        </p>
      )}
      {plan === "success" && (
        <p className="alert ok" role="status">
          Payment received. Your plan and credits appear once Stripe confirms the payment.
        </p>
      )}
      {(checkout === "cancelled" || plan === "cancelled") && (
        <p className="alert" role="status">
          Checkout cancelled.
        </p>
      )}
      {installed && (
        <div className="alert ok row spread">
          <span role="status">Slack workspace connected.</span>
          {slackUrl && (
            <a className="btn ghost" href={slackUrl}>
              Open Carl in Slack
            </a>
          )}
        </div>
      )}
      {error && (
        <p className="alert danger" role="alert">
          {errors[error]}
        </p>
      )}
      {github && active?.github && (
        <p className="alert ok" role="status">
          GitHub installation connected.
        </p>
      )}
      {active ? (
        <>
          <SetupChecklist {...active} />
          <ConnectTools workspaces={active.workspaces} />
          <Plan
            plan={active.plan}
            planAvailable={active.planAvailable}
            canInstall={active.canInstall}
            paying={plan === "success"}
            ownKey={active.ownKey}
          />
          {active.ownKey ? (
            <OwnKey
              credits={active.credits}
              autoTopUp={active.autoTopUp}
              canInstall={active.canInstall}
            />
          ) : (
            <section id="credits" className="card" aria-labelledby="balance-title">
              <div className="card-head">
                <h2 id="balance-title" className="eyebrow">
                  Credits
                </h2>
                <a className="linkbtn" href="/app/usage">
                  Usage history
                </a>
              </div>
              <p className="mode" data-mode="credits">
                {`carl credits: ${formatUsd(active.credits.included)} of ${wholeDollars(PLAN_INCLUDED_CREDITS)} left${active.plan.periodEnd === null ? "" : `, resets ${renewalDate(active.plan.periodEnd)}`}`}
              </p>
              <p className="balance">
                <Balance amount={active.credits.total} />
              </p>
              <dl className="buckets">
                <div>
                  <dt>Included this month</dt>
                  <dd>
                    <Balance amount={active.credits.included} />
                  </dd>
                  <dd className="fine">Used first. Resets with each paid month.</dd>
                </div>
                <div>
                  <dt>Purchased</dt>
                  <dd>
                    <Balance amount={active.credits.purchased} />
                  </dd>
                  <dd className="fine">Top-ups never expire.</dd>
                </div>
              </dl>
              <AddCredits autoTopUp={active.autoTopUp} canInstall={active.canInstall} />
            </section>
          )}
          <section className="card" aria-labelledby="workspaces-title">
            <div className="card-head">
              <h2 id="workspaces-title" className="eyebrow">
                Slack workspaces
              </h2>
            </div>
            {active.workspaces.length ? (
              <ul className="workspaces">
                {active.workspaces.map(({ teamId, teamName, installedAt }) => {
                  const date = new Date(installedAt).toISOString().slice(0, 10);
                  return (
                    <li key={teamId}>
                      <span>{teamName ?? teamId}</span>
                      <time dateTime={date}>Connected {date}</time>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="empty">No workspaces connected yet.</p>
            )}
          </section>
          {active.github && (
            <section className="card" aria-labelledby="github-title">
              <div className="card-head">
                <h2 id="github-title" className="eyebrow">
                  GitHub
                </h2>
              </div>
              {active.github.length ? (
                <ul className="workspaces">
                  {active.github.map(({ installationId, accountLogin, linkedAt }) => {
                    const date = new Date(linkedAt).toISOString().slice(0, 10);
                    return (
                      <li key={installationId}>
                        <span>{accountLogin}</span>
                        <time dateTime={date}>Connected {date}</time>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="empty">No GitHub accounts connected yet.</p>
              )}
              <p className="fine">
                Carl opens pull requests on the repositories you choose. It never merges.
              </p>
            </section>
          )}
        </>
      ) : (
        <p className="alert" role="status">
          Your session has no active organization. Sign out and sign in again.
        </p>
      )}
    </>
  );
}
