import { formatUsd } from "@carl/core";
import type { MicroUsd } from "@carl/core";
import type { ModalView, PlainTextOption } from "slack-web-api-client";
import { escapeSlack } from "../escape.js";
import { actions, button, context, divider, header, section } from "./blocks.js";
import { HOME_ACTIONS, HOME_INPUTS, HOME_MODALS } from "./ids.js";
import type { AutoTopUpHome } from "./types.js";
import type { HomeSection } from "./view.js";

const dollars = (amount: MicroUsd) => formatUsd(amount).replace(/\.00$/, "");
const plain = (text: string) => ({ type: "plain_text" as const, text });

const stopped: Record<NonNullable<AutoTopUpHome["stoppedReason"]>, string> = {
  declined: "your saved card was declined",
  needs_authentication: "your bank asked to confirm the payment",
  card_unavailable: "your saved card can no longer be charged",
  blocked_region: "Carl credits are not available in your billing region",
  unconfirmed: "Stripe never confirmed the last charge",
  payment_reversed: "a payment was refunded or disputed",
};

function cardLine(card: AutoTopUpHome["card"]) {
  if (!card) return "*Saved card:* none yet. Buy a credit pack once to save one.";
  const brand = card.brand ? card.brand.charAt(0).toUpperCase() + card.brand.slice(1) : "Card";
  return `*Saved card:* ${escapeSlack(brand)} ending ${escapeSlack(card.last4 ?? "----")}`;
}

export function autoTopUpSection(home: AutoTopUpHome): HomeSection {
  const { enabled, threshold, amount, monthlyCap, chargedThisMonth, stoppedReason } = home;
  const status = enabled
    ? `*Status:* on. When credits fall below ${dollars(threshold)}, Carl adds ${dollars(amount)}, up to ${dollars(monthlyCap)} a month.`
    : "*Status:* off. Carl stops when the balance runs out.";
  const credits = home.dashboardUrl
    ? [{ ...button("Add credits", HOME_ACTIONS.addCredits), url: home.dashboardUrl }]
    : [];
  return [
    divider,
    header("Auto top-up"),
    section(
      [
        status,
        cardLine(home.card),
        `*This month:* ${dollars(chargedThisMonth)} of ${dollars(monthlyCap)}`,
      ].join("\n"),
    ),
    ...(stoppedReason
      ? [
          context(
            `Turned off because ${stopped[stoppedReason]}. Add credits, then turn it back on.`,
          ),
        ]
      : []),
    actions(button("Edit auto top-up", HOME_ACTIONS.openAutoTopUp), ...credits),
  ];
}

function dollarInput(id: string, label: string, value: MicroUsd, hint: string) {
  return {
    type: "input" as const,
    block_id: id,
    label: plain(label),
    hint: plain(hint),
    element: {
      type: "plain_text_input" as const,
      action_id: id,
      initial_value: dollars(value).slice(1),
      max_length: 8,
    },
  };
}

export function autoTopUpModal(home: AutoTopUpHome): ModalView {
  const on: PlainTextOption = { text: plain("On"), value: "on" };
  const off: PlainTextOption = { text: plain("Off"), value: "off" };
  return {
    type: "modal",
    callback_id: HOME_MODALS.autoTopUp,
    title: plain("Auto top-up"),
    submit: plain("Save"),
    close: plain("Cancel"),
    blocks: [
      {
        type: "input",
        block_id: HOME_INPUTS.enabled,
        label: plain("Auto top-up"),
        hint: plain("Charges the card saved at your last credit purchase."),
        element: {
          type: "static_select",
          action_id: HOME_INPUTS.enabled,
          options: [on, off],
          initial_option: home.enabled ? on : off,
        },
      },
      dollarInput(
        HOME_INPUTS.threshold,
        "When credits fall below",
        home.threshold,
        "Whole dollars, from $1 to $500.",
      ),
      dollarInput(HOME_INPUTS.amount, "Add", home.amount, "Whole dollars, from $10 to $500."),
      dollarInput(
        HOME_INPUTS.monthlyCap,
        "Monthly limit",
        home.monthlyCap,
        "Auto top-up stops for the month at this total.",
      ),
    ],
  };
}
