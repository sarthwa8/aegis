// Pre-run cost estimation: two clearly-labeled numbers, never a fake single
// prediction (the Colosseum honesty discipline).
//
// 1. Worst-case ceiling — pure arithmetic, always available. Every turn runs
//    to the full output cap and the session resends the growing history each
//    turn, so turn i's input is the base context plus i prior exchanges.
// 2. Typical — median per-session cost from the ledger for this project+model,
//    only shown once there's history.

import { costUSD, type TokenUsage } from "./pricing.js";
import type { LedgerRecord } from "./ledger.js";

export interface EstimateInput {
  model: string;
  maxTurns: number;
  /** Assumed tokens of project context + prompt per turn. Conservative default. */
  baseContextTokens?: number;
  /** Output cap per turn. */
  maxOutputTokensPerTurn?: number;
}

export function worstCaseCeilingUSD(input: EstimateInput): number {
  const base = input.baseContextTokens ?? 20_000;
  const maxOut = input.maxOutputTokensPerTurn ?? 8_000;
  const u: TokenUsage = { inputTokens: 0, outputTokens: 0 };
  for (let i = 0; i < input.maxTurns; i++) {
    u.inputTokens += base + i * (maxOut + 500); // history grows each turn
    u.outputTokens += maxOut;
  }
  return costUSD(input.model, u);
}

export interface TypicalEstimate {
  medianSessionUsd: number;
  sessions: number;
}

export function typicalFromLedger(
  records: LedgerRecord[],
  projectDir: string,
  model?: string,
): TypicalEstimate | undefined {
  const bySession = new Map<string, number>();
  for (const rec of records) {
    if (rec.projectDir !== projectDir) continue;
    if (model && rec.model !== model) continue;
    bySession.set(rec.sessionId, (bySession.get(rec.sessionId) ?? 0) + rec.costUsd);
  }
  const totals = [...bySession.values()].sort((a, b) => a - b);
  if (totals.length === 0) return undefined;
  const mid = Math.floor(totals.length / 2);
  const median =
    totals.length % 2 === 1 ? totals[mid] : (totals[mid - 1] + totals[mid]) / 2;
  return { medianSessionUsd: median, sessions: totals.length };
}
