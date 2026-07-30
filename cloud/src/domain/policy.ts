// Policy-as-code evaluation. An org defines caps and allowlists; the CLI pulls
// the policy and enforces it client-side, and CI can enforce it too. Pure so it
// runs identically in the Lambda, the CLI, and a CI check.

import { z } from "zod";

export const OrgPolicySchema = z.object({
  /** Hard ceiling on a single session's spend. */
  perSessionCapUsd: z.number().positive().optional(),
  /** Rolling 24h ceiling per developer. */
  perDeveloperDailyCapUsd: z.number().positive().optional(),
  /** If set, only these models may be used. */
  modelAllowlist: z.array(z.string()).optional(),
  /** Models explicitly forbidden (takes precedence over the allowlist). */
  modelBlocklist: z.array(z.string()).optional(),
});
export type OrgPolicy = z.infer<typeof OrgPolicySchema>;

export interface PolicyContext {
  model: string;
  sessionSpendUsd: number;
  developerDailySpendUsd: number;
  /** Additional projected spend for the action being checked. */
  pendingUsd?: number;
}

export interface PolicyViolation {
  code: "model_blocked" | "model_not_allowed" | "session_cap" | "daily_cap";
  message: string;
}

export interface PolicyResult {
  allowed: boolean;
  violations: PolicyViolation[];
}

export function evaluatePolicy(policy: OrgPolicy, ctx: PolicyContext): PolicyResult {
  const violations: PolicyViolation[] = [];
  const pending = ctx.pendingUsd ?? 0;

  if (policy.modelBlocklist?.includes(ctx.model)) {
    violations.push({ code: "model_blocked", message: `Model ${ctx.model} is blocked by org policy.` });
  } else if (policy.modelAllowlist && !policy.modelAllowlist.includes(ctx.model)) {
    violations.push({
      code: "model_not_allowed",
      message: `Model ${ctx.model} is not in the org allowlist (${policy.modelAllowlist.join(", ")}).`,
    });
  }

  if (policy.perSessionCapUsd !== undefined && ctx.sessionSpendUsd + pending > policy.perSessionCapUsd) {
    violations.push({
      code: "session_cap",
      message: `Session spend would exceed the org cap of $${policy.perSessionCapUsd.toFixed(2)}.`,
    });
  }

  if (
    policy.perDeveloperDailyCapUsd !== undefined &&
    ctx.developerDailySpendUsd + pending > policy.perDeveloperDailyCapUsd
  ) {
    violations.push({
      code: "daily_cap",
      message: `Your spend today would exceed the org daily cap of $${policy.perDeveloperDailyCapUsd.toFixed(2)}.`,
    });
  }

  return { allowed: violations.length === 0, violations };
}
