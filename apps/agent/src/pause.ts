/** The note a member gets when Carl is paused and their request did not start. */
export const pausedMessage = "Carl is paused for a few minutes, nothing was charged.";

/**
 * The operator kill-switch. Set the CARL_PAUSED secret to 1 to stop new tasks and background
 * learning; tasks already running finish. Delete the secret to resume.
 */
export function carlPaused(env: { readonly CARL_PAUSED?: string | undefined }): boolean {
  return /^(1|true|on|yes)$/i.test(env.CARL_PAUSED?.trim() ?? "");
}
