import type {
  ActionsBlock,
  Button,
  ContextBlock,
  DividerBlock,
  HeaderBlock,
  SectionBlock,
} from "slack-web-api-client";

export function header(text: string): HeaderBlock {
  return { type: "header", text: { type: "plain_text", text } };
}

export const divider: DividerBlock = { type: "divider" };

/** `text` is mrkdwn the caller has already escaped. */
export function section(text: string, accessory?: SectionBlock["accessory"]): SectionBlock {
  return { type: "section", text: { type: "mrkdwn", text }, ...(accessory && { accessory }) };
}

export function context(text: string): ContextBlock {
  return { type: "context", elements: [{ type: "mrkdwn", text }] };
}

export function button(text: string, actionId: string, value?: string): Button {
  return {
    type: "button",
    text: { type: "plain_text", text },
    action_id: actionId,
    ...(value === undefined ? {} : { value }),
  };
}

export function actions(...elements: ActionsBlock["elements"]): ActionsBlock {
  return { type: "actions", elements };
}
