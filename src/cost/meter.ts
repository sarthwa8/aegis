// CostMeter folds token usage into a live session cost.
//
// During a turn, each API message's usage is priced with the local table
// (provisional, powers the live meter and mid-turn budget checks). The SDK
// splits one API response into several assistant messages that all carry the
// SAME usage, so usage is keyed by message id and replaced, never summed.
//
// When a turn's result arrives, the SDK's `total_cost_usd` is authoritative.
// It is cumulative for the whole query(), so a turn's cost is the delta from
// the previous result. On the first result of a query that resumed an existing
// session the SDK may (or may not) have folded in the transcript's earlier
// spend; whichever reading lands closer to the locally priced turn wins.

import { costUSD, type TokenUsage } from "./pricing.js";

export interface MeterSnapshot {
  /** Provisional cost of the in-flight turn (locally priced). */
  turnCostUsd: number;
  /** Reconciled total for the session, including carried-over spend. */
  sessionCostUsd: number;
  tokens: {
    input: number;
    output: number;
    cacheRead: number;
    cacheWrite: number;
  };
  turns: number;
}

interface InflightEntry {
  cost: number;
  usage: TokenUsage;
}

export class CostMeter {
  private model: string;
  private sessionCost: number;
  private readonly carriedAtStart: number;
  /** sessionCost when the current query() began. */
  private queryBase: number;
  /** Latest cumulative total_cost_usd seen in the current query(). */
  private lastReported: number | undefined;
  private inflight = new Map<string, InflightEntry>();
  private anonCounter = 0;
  private turns = 0;
  private tokens = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };

  constructor(model: string, carriedOverUsd = 0) {
    this.model = model;
    this.sessionCost = carriedOverUsd;
    this.carriedAtStart = carriedOverUsd;
    this.queryBase = carriedOverUsd;
  }

  setModel(model: string): void {
    this.model = model;
  }

  /**
   * Record one API message's usage for the in-flight turn. Repeated calls with
   * the same messageId replace the earlier figure (the SDK re-sends it per block).
   */
  addUsage(u: TokenUsage, messageId?: string): void {
    const key = messageId ?? `anon-${++this.anonCounter}`;
    const prev = this.inflight.get(key);
    if (prev) this.adjustTokens(prev.usage, -1);
    this.inflight.set(key, { cost: costUSD(this.model, u), usage: u });
    this.adjustTokens(u, 1);
  }

  /** Provisional, locally priced cost of the in-flight turn. */
  turnCostUsd(): number {
    let sum = 0;
    for (const e of this.inflight.values()) sum += e.cost;
    return sum;
  }

  /**
   * Close out the turn. `reportedCumulativeUsd` is the SDK's total_cost_usd when
   * present. Returns the reconciled cost of this turn alone.
   */
  completeTurn(reportedCumulativeUsd?: number): number {
    const provisional = this.turnCostUsd();
    const reported = reportedCumulativeUsd;
    let turn: number;

    if (reported === undefined || !Number.isFinite(reported) || reported < 0) {
      turn = provisional;
    } else if (reported === 0 && provisional > 0) {
      // Crash/startup-error results can carry zeroed totals.
      turn = provisional;
    } else if (this.lastReported === undefined) {
      const fresh = reported;
      const withoutHistory = reported - this.queryBase;
      const historyIncluded =
        this.queryBase > 0 &&
        withoutHistory >= 0 &&
        Math.abs(withoutHistory - provisional) < Math.abs(fresh - provisional);
      turn = historyIncluded ? withoutHistory : fresh;
      this.lastReported = reported;
    } else {
      const delta = reported - this.lastReported;
      // A drop means the SDK reset its running total; the figure is fresh.
      turn = delta >= 0 ? delta : reported;
      this.lastReported = reported;
    }

    this.sessionCost += turn;
    this.inflight.clear();
    this.turns += 1;
    return turn;
  }

  /**
   * A fresh query() was started against the same session (crash recovery or a
   * budget change). Spend seen on an unfinished turn is kept, conservatively.
   */
  rebaseQuery(): void {
    this.sessionCost += this.turnCostUsd();
    this.inflight.clear();
    this.queryBase = this.sessionCost;
    this.lastReported = undefined;
  }

  /** Live figure for the status bar: reconciled total plus the in-flight turn. */
  liveSessionCostUsd(): number {
    return this.sessionCost + this.turnCostUsd();
  }

  /** Spend added since this process started (excludes carried-over history). */
  spentThisRunUsd(): number {
    return this.liveSessionCostUsd() - this.carriedAtStart;
  }

  snapshot(): MeterSnapshot {
    return {
      turnCostUsd: this.turnCostUsd(),
      sessionCostUsd: this.sessionCost,
      tokens: { ...this.tokens },
      turns: this.turns,
    };
  }

  private adjustTokens(u: TokenUsage, sign: 1 | -1): void {
    this.tokens.input += sign * u.inputTokens;
    this.tokens.output += sign * u.outputTokens;
    this.tokens.cacheRead += sign * (u.cacheReadTokens ?? 0);
    this.tokens.cacheWrite += sign * (u.cacheWriteTokens ?? 0);
  }
}
