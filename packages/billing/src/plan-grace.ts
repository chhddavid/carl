/** How long a workspace installed before the plan launched keeps working on its credits. */
export const PLAN_GRACE_MS = 30 * 24 * 60 * 60 * 1_000;

/**
 * When the grace window ends for a workspace with no plan, or undefined when none applies: the
 * launch date is unset, the workspace installed at or after the launch, or the window is over.
 */
export function planGraceEnds(
  launchAt: number | undefined,
  installedAt: number,
  now: number,
): number | undefined {
  if (launchAt === undefined || installedAt >= launchAt) return undefined;
  const ends = launchAt + PLAN_GRACE_MS;
  return now < ends ? ends : undefined;
}
