/** Interaction identifiers. Every App Home action and modal starts with `home:`. */
export const HOME_ACTIONS = Object.freeze({
  selectModel: "home:model:select",
  selectAiMode: "home:ai-mode:select",
  openKey: "home:key:open",
  openLimit: "home:limit:open",
  openDefaultLimit: "home:default-limit:open",
  deleteMemory: "home:memory:delete",
  openInstructions: "home:instructions:open",
  openAutoTopUp: "home:auto-top-up:open",
  /** A link button. Slack still sends the click, which needs no handling. */
  addCredits: "home:auto-top-up:credits",
});

export const HOME_MODALS = Object.freeze({
  key: "home:key:submit",
  limit: "home:limit:submit",
  defaultLimit: "home:default-limit:submit",
  autoTopUp: "home:auto-top-up:submit",
  instructions: "home:instructions:submit",
});

/** Block and action ids of modal inputs, as they appear in `view.state.values`. */
export const HOME_INPUTS = Object.freeze({
  key: "key",
  member: "member",
  amount: "amount",
  enabled: "enabled",
  threshold: "threshold",
  monthlyCap: "monthlyCap",
  instructions: "instructions",
});
