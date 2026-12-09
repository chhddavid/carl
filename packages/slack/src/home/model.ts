import type { ModelSpec } from "@carl/core";
import type { PlainTextOption } from "slack-web-api-client";
import { escapeSlack } from "../escape.js";
import { button, context, divider, header, section } from "./blocks.js";
import { HOME_ACTIONS } from "./ids.js";
import type { KeyProvider, ModelHome, ModelKeysHome } from "./types.js";
import type { HomeSection } from "./view.js";

/** The select option value for a model, parsed back by `modelOptionValue`. */
export function modelOptionValue(spec: ModelSpec) {
  return `${spec.provider}:${spec.id}`;
}

function option(spec: ModelSpec): PlainTextOption {
  const label = spec.id;
  return {
    text: { type: "plain_text", text: label.length > 75 ? `${label.slice(0, 74)}…` : label },
    value: modelOptionValue(spec),
  };
}

const modelSource = {
  workspace: "Chosen by a workspace admin in App Home.",
  environment: "From this deployment's configuration.",
  default: "The first model your own key can run. An admin can pick another.",
} as const;

export function modelSection(model: ModelHome, isAdmin: boolean): HomeSection {
  const { current, source, options } = model;
  const text = `*Default model:* \`${escapeSlack(current.id)}\``;
  const selectable = isAdmin && options.length > 0;
  const initial = options.find(
    ({ provider, id }) => provider === current.provider && id === current.id,
  );
  return [
    divider,
    header("Model"),
    section(
      text,
      selectable
        ? {
            type: "static_select",
            action_id: HOME_ACTIONS.selectModel,
            placeholder: { type: "plain_text", text: "Choose a model" },
            options: options.slice(0, 100).map(option),
            ...(initial && { initial_option: option(initial) }),
          }
        : undefined,
    ),
    context(modelSource[source]),
  ];
}

const providerName: Record<KeyProvider, string> = {
  anthropic: "Anthropic",
  openai: "OpenAI",
  openrouter: "OpenRouter",
};
const keyStatus = {
  stored: "Saved in Slack",
  environment: "From environment",
  unset: "Not set",
} as const;

/** Shows only whether a key exists and where it came from, never any part of it. */
export function modelKeySection(keys: ModelKeysHome, isAdmin: boolean): HomeSection {
  const canSave = isAdmin && keys.storage;
  return [
    divider,
    header("Model keys"),
    ...keys.providers.map(({ provider, status }) =>
      section(
        `*${providerName[provider]}:* ${keyStatus[status]}`,
        canSave
          ? button(status === "stored" ? "Replace key" : "Set key", HOME_ACTIONS.openKey, provider)
          : undefined,
      ),
    ),
    ...(isAdmin && !keys.storage
      ? [context("Set `MCP_TOKEN_ENCRYPTION_KEY` to store model keys from Slack.")]
      : []),
  ];
}
