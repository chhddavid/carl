import type { ModalView } from "slack-web-api-client";
import { HOME_INPUTS, HOME_MODALS } from "./ids.js";
import type { KeyProvider } from "./types.js";

const plain = (text: string) => ({ type: "plain_text" as const, text });
const amountHint = plain("Dollars, such as 20 or 12.50, up to $100,000. Type none to remove it.");

function modal(title: string, callbackId: string, blocks: ModalView["blocks"], metadata = "") {
  return {
    type: "modal",
    callback_id: callbackId,
    title: plain(title),
    submit: plain("Save"),
    close: plain("Cancel"),
    private_metadata: metadata,
    blocks,
  } satisfies ModalView;
}

function amountInput(label: string): ModalView["blocks"][number] {
  return {
    type: "input",
    block_id: HOME_INPUTS.amount,
    label: plain(label),
    hint: amountHint,
    element: { type: "plain_text_input", action_id: HOME_INPUTS.amount, max_length: 12 },
  };
}

export function modelKeyModal(provider: KeyProvider): ModalView {
  const name = provider === "anthropic" ? "Anthropic" : "OpenRouter";
  const prefix = provider === "anthropic" ? "sk-ant-" : "sk-or-";
  return modal(
    `${name} key`,
    HOME_MODALS.key,
    [
      {
        type: "input",
        block_id: HOME_INPUTS.key,
        label: plain(`${name} API key`),
        hint: plain(`Starts with ${prefix}. Carl encrypts it and never shows it again.`),
        element: {
          type: "plain_text_input",
          action_id: HOME_INPUTS.key,
          min_length: 20,
          max_length: 512,
        },
      },
    ],
    provider,
  );
}

export function memberLimitModal(): ModalView {
  return modal("Member limit", HOME_MODALS.limit, [
    {
      type: "input",
      block_id: HOME_INPUTS.member,
      label: plain("Member"),
      element: { type: "users_select", action_id: HOME_INPUTS.member },
    },
    amountInput("Monthly limit"),
  ]);
}

export function defaultLimitModal(): ModalView {
  return modal("Default member limit", HOME_MODALS.defaultLimit, [
    amountInput("Monthly limit for members without their own"),
  ]);
}
