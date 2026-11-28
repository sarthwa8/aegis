// The budget guard Aegis installs into Claude Code as a PreToolUse hook, and
// the status line. Pure decision + rendering logic; I/O lives in commands.ts.
//
// Semantics match the Aegis agent: a one-time heads-up at 80%, and at 100%
// every tool call is denied with an instruction to finish or back out of the
// current change and summarize. Claude Code shows the reason to the model, so
// the session lands instead of being killed mid-edit.

import { formatUSD } from "../cost/pricing.js";
import type { TranscriptSummary } from "./transcript.js";

export const WARN_FRACTION = 0.8;

export type GuardDecision =
  | { kind: "allow" }
  | { kind: "warn"; context: string }
  | { kind: "deny"; reason: string };

export function guardDecision(spentUsd: number, budgetUsd: number | undefined, alreadyWarned: boolean): GuardDecision {
  if (!budgetUsd || budgetUsd <= 0) return { kind: "allow" };
  const f = spentUsd / budgetUsd;
  if (f >= 1) {
    return {
      kind: "deny",
      reason:
        `Aegis budget reached: this session has used ${formatUSD(spentUsd)} of its ${formatUSD(budgetUsd)} budget. ` +
        "Do not start new work. Finish or safely abandon the current change without further tool calls, then summarize " +
        "what is done and what remains so the work can be handed off. (The developer can raise the cap with `aegis cc budget <usd>`.)",
    };
  }
  if (f >= WARN_FRACTION && !alreadyWarned) {
    return {
      kind: "warn",
      context:
        `Aegis budget notice: ${Math.round(f * 100)}% of this session's ${formatUSD(budgetUsd)} budget is spent. ` +
        "Prioritize finishing the current change; avoid starting anything new.",
    };
  }
  return { kind: "allow" };
}

/** The JSON a PreToolUse hook prints, or undefined to print nothing (allow). */
export function hookOutput(d: GuardDecision): Record<string, unknown> | undefined {
  if (d.kind === "deny") {
    return { hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: d.reason } };
  }
  if (d.kind === "warn") {
    return { hookSpecificOutput: { hookEventName: "PreToolUse", additionalContext: d.context } };
  }
  return undefined;
}

const C = {
  brass: "\x1b[38;5;179m",
  dim: "\x1b[2m",
  green: "\x1b[32m",
  yellow: "\x1b[33m",
  red: "\x1b[31m",
  reset: "\x1b[0m",
};

/** One line for Claude Code's status bar. */
export function renderStatusLine(
  s: Pick<TranscriptSummary, "costUsd" | "contextTokens" | "unpricedModels">,
  budgetUsd: number | undefined,
  opts: { color?: boolean; todayUsd?: number } = {},
): string {
  const c = opts.color === false ? { brass: "", dim: "", green: "", yellow: "", red: "", reset: "" } : C;
  const parts: string[] = [`${c.brass}◆ aegis${c.reset}`, `${formatUSD(s.costUsd)} session`];
  if (opts.todayUsd !== undefined) parts.push(`${c.dim}${formatUSD(opts.todayUsd)} today${c.reset}`);
  if (s.contextTokens) parts.push(`${c.dim}ctx ${Math.round(s.contextTokens / 1000)}k${c.reset}`);
  if (budgetUsd) {
    const f = s.costUsd / budgetUsd;
    const color = f >= 1 ? c.red : f >= WARN_FRACTION ? c.yellow : c.green;
    const filled = Math.min(8, Math.max(0, Math.round(f * 8)));
    const bar = "▓".repeat(filled) + "░".repeat(8 - filled);
    parts.push(`${color}${bar} ${Math.round(f * 100)}% of ${formatUSD(budgetUsd)}${f >= 1 ? " · tools blocked" : ""}${c.reset}`);
  }
  if (s.unpricedModels.length) parts.push(`${c.dim}(${s.unpricedModels.join(", ")} unpriced)${c.reset}`);
  return parts.join(` ${c.dim}·${c.reset} `);
}
