export type PlanReason = 'onboarding' | 'profile_change' | 'rebalance' | 'manual';

/** Phase 1 stub: real planner lands in Phase 5. */
export async function buildPlan(userId: string, reason: PlanReason) {
  return { userId, reason, sessions: 0 };
}
