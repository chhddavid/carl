import type { PlainTextOption } from "slack-web-api-client";
import { actions, divider, header, section } from "./blocks.js";
import { HOME_ACTIONS } from "./ids.js";
import { keyRows } from "./keys.js";
import type { AiModeHome, ModelKeysHome } from "./types.js";
import type { HomeSection } from "./view.js";

const plain = (text: string) => ({ type: "plain_text" as const, text });

const credits: PlainTextOption = {
  text: plain("Carl's AI (credits)"),
  description: plain("Each task costs what the AI costs us, plus 20%."),
  value: "credits",
};
const own: PlainTextOption = {
  text: plain("Your own key"),
  description: plain("Pay us $0 on top of your AI bill."),
  value: "own",
};

/**
 * Hosted only. The explanation and the keys live here, in plain words, because this is where
 * the choice is made: picking your own key with none saved asks for one right away. Every block
 * is a section so nothing sits tight against the one above it.
 */
export function aiModeSection(
  ai: AiModeHome,
  isAdmin: boolean,
  keys: ModelKeysHome | undefined,
): HomeSection {
  const current = ai.mode === "own" ? own : credits;
  // Members can't change any of this, so they get which AI is on and who can change it.
  if (!isAdmin) {
    return [
      divider,
      header("AI and billing"),
      section(
        `*Right now:* ${current.text.text}. ${current.description?.text ?? ""}\nAn admin can change this.`,
      ),
    ];
  }
  return [
    divider,
    header("AI and billing"),
    section(`*Right now:* ${ai.mode === "own" ? "your own key" : "Carl's AI (credits)"}.`),
    section(
      [
        "Each task costs what the AI costs us, plus a flat 20%. Or use your own key and pay us $0 on top.",
        "",
        "*On Carl's AI,* $39 of credits land each month and reset each billing cycle. Credits you buy never expire.",
        "",
        "*On your own key,* no monthly credits land. The $39 plan is the whole fee, and we add $0 on top of your AI bill. Coding server time is included, up to " +
          `${String(ai.sandboxDailyCap)} coding jobs a day. Credits you already bought stay in your balance.`,
        "",
        "If you switch part way through a month, this month's credits stay until your next billing date.",
      ].join("\n"),
    ),
    actions({
      type: "radio_buttons",
      action_id: HOME_ACTIONS.selectAiMode,
      options: [credits, own],
      initial_option: current,
    }),
    ...(keys
      ? [
          section(
            "*Your keys*\nSave one key per provider. Carl checks each key when you save it, and uses the one that matches the model you pick.",
          ),
          ...keyRows(keys, isAdmin, ai.mode),
        ]
      : []),
  ];
}
