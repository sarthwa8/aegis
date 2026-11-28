// Pre-run cost estimation: clearly-labeled ceilings plus what this project
// actually cost before — never a fake single prediction.
//
// 1. Ceilings — pure arithmetic, always available. Every turn runs to the full
//    output cap and the session re-sends its growing history each turn. Two
//    readings: no prompt caching (a hard upper bound), and with caching, where
//    the re-sent prefix bills at the cache-read rate (what a long session
//    really costs when every turn runs long).
// 2. Typical — median and p90 of per-session cost from the ledger for this
//    project + model, only once there is history.

import { resolveRate } from "./pricing.js";
import type { LedgerRecord } from "./ledger.js";

export const DEFAULT_BASE_CONTEXT_TOKENS = 20_000;
export const DEFAULT_MAX_OUTPUT_PER_TURN = 8_000;
/** Tool-call and tool-result overhead re-sent each turn on top of the output. */
const PER_TURN_OVERHEAD_TOKENS = 500;

export interface CeilingInput {
  model: string;
  maxTurns: number;
  /** Tokens in the user's prompt, added to the base context. */
  promptTokens?: number;
  /** Assumed tokens of system prompt + project context per turn. */
  baseContextTokens?: number;
  maxOutputTokensPerTurn?: number;
}

export interface Ceilings {
  /** Upper bound: nothing is served from the prompt cache. */
  noCacheUsd: number;
  /** Same turns with the re-sent history billed as cache reads. */
  cachedUsd: number;
}

/** Rough token count for English prose and code (~4 characters per token). */
export function approxTokens(text: string): number {
  return Math.ceil(text.length / 4);
}

/** Undefined when the model has no known price. */
export function ceilings(input: CeilingInput): Ceilings | undefined {
  const r = resolveRate(input.model);
  if (!r) return undefined;
  const base = (input.baseContextTokens ?? DEFAULT_BASE_CONTEXT_TOKENS) + (input.promptTokens ?? 0);
  const out = input.maxOutputTokensPerTurn ?? DEFAULT_MAX_OUTPUT_PER_TURN;
  const growth = out + PER_TURN_OVERHEAD_TOKENS;

  let noCache = 0;
  let cached = 0;
  for (let i = 0; i < input.maxTurns; i++) {
    const fresh = i === 0 ? base : growth;
    const resent = i === 0 ? 0 : base + (i - 1) * growth;
    noCache += (fresh + resent) * r.in + out * r.out;
    cached += fresh * r.cacheWrite + resent * r.cacheRead + out * r.out;
  }
  return { noCacheUsd: noCache / 1e6, cachedUsd: cached / 1e6 };
}

export interface TypicalEstimate {
  sessions: number;
  medianSessionUsd: number;
  p90SessionUsd: number;
  medianTurns: number;
  p90Turns: number;
}

export function typicalFromLedger(
  records: LedgerRecord[],
  projectDir: string,
  model?: string,
): TypicalEstimate | undefined {
  const bySession = new Map<string, { cost: number; turns: number }>();
  for (const rec of records) {
    if (rec.projectDir !== projectDir) continue;
    if (model && rec.model !== model) continue;
    const s = bySession.get(rec.sessionId) ?? { cost: 0, turns: 0 };
    s.cost += rec.costUsd;
    s.turns += 1;
    bySession.set(rec.sessionId, s);
  }
  if (bySession.size === 0) return undefined;
  const costs = [...bySession.values()].map((s) => s.cost).sort((a, b) => a - b);
  const turns = [...bySession.values()].map((s) => s.turns).sort((a, b) => a - b);
  return {
    sessions: costs.length,
    medianSessionUsd: median(costs),
    p90SessionUsd: nearestRank(costs, 0.9),
    medianTurns: median(turns),
    p90Turns: nearestRank(turns, 0.9),
  };
}

function median(sorted: number[]): number {
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/** Nearest-rank quantile of an ascending array. */
function nearestRank(sorted: number[], q: number): number {
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil(q * sorted.length) - 1));
  return sorted[idx];
}

/** Rough cost of carrying out a plan the agent proposed, from its size and the current context. */
export function planEstimate(plan: string, model: string, contextTokens: number): { steps: number; turns: number; cachedUsd: number; noCacheUsd: number } | undefined {
  const steps = plan.split("\n").filter((l) => /^\s*(\d+[.)]|[-*•])\s+\S/.test(l)).length || 3;
  const turns = Math.min(30, Math.max(4, steps * 2));
  const c = ceilings({ model, maxTurns: turns, baseContextTokens: Math.max(contextTokens, DEFAULT_BASE_CONTEXT_TOKENS) });
  return c && { steps, turns, ...c };
}
