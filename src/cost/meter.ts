// CostMeter folds token usage into a live session cost.
//
// During a turn, each assistant message's usage is priced with the local table
// (provisional, powers the live meter). When the turn's result message arrives
// carrying the SDK's own cost figure, that number is authoritative and replaces
// the provisional figure.
//
// The SDK reports `total_cost_usd` on result messages. Empirically this is
// cumulative for the session, but the meter is defensive: a reported value
// >= the previous session total is treated as cumulative; a smaller value is
// treated as per-turn and added. Either semantics lands on the right total.

import { costUSD, type TokenUsage } from "./pricing.js";

export interface MeterSnapshot {
  /** Provisional cost of the in-flight turn (locally priced). */
  turnCostUsd: number;
  /** Reconciled total for the session. */
  sessionCostUsd: number;
  tokens: {
    input: number;
    output: number;
    cacheRead: number;
    cacheWrite: number;
  };
  turns: number;
}

export class CostMeter {
  private model: string;
  private turnCost = 0;
  private sessionCost = 0;
  private turns = 0;
  private tokens = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };
  /** Spend carried over from a resumed session (from the ledger). */
  private carriedOver = 0;

  constructor(model: string, carriedOverUsd = 0) {
    this.model = model;
    this.carriedOver = carriedOverUsd;
    this.sessionCost = carriedOverUsd;
  }

  setModel(model: string): void {
    this.model = model;
  }

  /** Fold one assistant message's usage into the in-flight turn. */
  addUsage(u: TokenUsage): void {
    this.turnCost += costUSD(this.model, u);
    this.tokens.input += u.inputTokens;
    this.tokens.output += u.outputTokens;
    this.tokens.cacheRead += u.cacheReadTokens ?? 0;
    this.tokens.cacheWrite += u.cacheWriteTokens ?? 0;
  }

  /**
   * Close out the turn. `reportedCostUsd` is the SDK's figure when present.
   * Returns the reconciled cost of this turn.
   */
  completeTurn(reportedCostUsd?: number): number {
    let turn: number;
    if (reportedCostUsd === undefined || Number.isNaN(reportedCostUsd)) {
      turn = this.turnCost;
      this.sessionCost += turn;
    } else {
      const queryCostSoFar = this.sessionCost - this.carriedOver;
      if (reportedCostUsd >= queryCostSoFar) {
        // Cumulative for this query: session = carryover + reported.
        turn = reportedCostUsd - queryCostSoFar;
        this.sessionCost = this.carriedOver + reportedCostUsd;
      } else {
        // Per-turn figure.
        turn = reportedCostUsd;
        this.sessionCost += turn;
      }
    }
    this.turnCost = 0;
    this.turns += 1;
    return turn;
  }

  /** A fresh query() was started against the same session (e.g. crash recovery). */
  rebaseQuery(): void {
    this.carriedOver = this.sessionCost;
  }

  /** Live figure for the status bar: reconciled total plus the in-flight turn. */
  liveSessionCostUsd(): number {
    return this.sessionCost + this.turnCost;
  }

  snapshot(): MeterSnapshot {
    return {
      turnCostUsd: this.turnCost,
      sessionCostUsd: this.sessionCost,
      tokens: { ...this.tokens },
      turns: this.turns,
    };
  }
}
