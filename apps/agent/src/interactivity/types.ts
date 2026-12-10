import type { HomeContext } from "../home-tab.js";
import type { Interaction } from "./payloads.js";

export interface InteractionContext extends HomeContext {
  /** When the request arrived, for Slack's three-second acknowledgement budget. */
  readonly startedAt: number;
  /** Work that may outlast Slack's three-second acknowledgement. */
  readonly later: (name: string, work: () => Promise<unknown>) => void;
}

/** Handles every interaction whose action id or modal callback id starts with `prefix`. */
export interface InteractionRoute {
  readonly prefix: string;
  handle(payload: Interaction, context: InteractionContext): Promise<Response>;
}

export const acknowledged = () => new Response(null, { status: 200 });

/** Keeps a modal open with an error under the named input block. */
export function inputErrors(errors: Record<string, string>) {
  return Response.json({ response_action: "errors", errors });
}

/** Replaces the open modal with the next step. */
export function updateModal(view: unknown) {
  return Response.json({ response_action: "update", view });
}
