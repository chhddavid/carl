/** Interaction identifiers. Every App Home action and modal starts with `home:`. */
export const HOME_ACTIONS = Object.freeze({
  selectModel: "home:model:select",
  openKey: "home:key:open",
  openLimit: "home:limit:open",
  openDefaultLimit: "home:default-limit:open",
  deleteMemory: "home:memory:delete",
  learningChannels: "home:learning:channels",
});

export const HOME_MODALS = Object.freeze({
  key: "home:key:submit",
  limit: "home:limit:submit",
  defaultLimit: "home:default-limit:submit",
});

/** Block and action ids of modal inputs, as they appear in `view.state.values`. */
export const HOME_INPUTS = Object.freeze({
  key: "key",
  member: "member",
  amount: "amount",
});
