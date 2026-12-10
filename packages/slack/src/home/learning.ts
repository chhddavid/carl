import { learningChannelPicker } from "../onboarding.js";
import { context, divider, header, section } from "./blocks.js";
import { HOME_ACTIONS } from "./ids.js";
import type { HomeSection } from "./view.js";

/** Admins choose which public channels Carl joins to learn from. */
export function learningSection(channels: readonly string[]): HomeSection {
  return [
    divider,
    header("Channel learning"),
    section(
      "*Channels I learn from.* I join these quietly and never post there.",
      learningChannelPicker(HOME_ACTIONS.learningChannels, channels),
    ),
    context(
      "I also learn from channels someone invites me to. Removing a channel here does not make me leave it: use `/remove @Carl` in that channel.",
    ),
  ];
}
