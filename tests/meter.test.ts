import { describe, expect, it } from "vitest";
import { CostMeter } from "../src/cost/meter.js";

// claude-haiku-4-5: $1/MTok in, $5/MTok out → 100k in + 100k out = $0.60
const USAGE_100K = { inputTokens: 100_000, outputTokens: 100_000 };
const COST_100K = 0.6;

describe("CostMeter", () => {
  it("accumulates provisional turn cost from usage", () => {
    const m = new CostMeter("claude-haiku-4-5");
    m.addUsage(USAGE_100K);
    m.addUsage(USAGE_100K);
    expect(m.snapshot().turnCostUsd).toBeCloseTo(2 * COST_100K, 10);
    expect(m.liveSessionCostUsd()).toBeCloseTo(2 * COST_100K, 10);
  });

  it("rolls provisional cost into the session when no report arrives", () => {
    const m = new CostMeter("claude-haiku-4-5");
    m.addUsage(USAGE_100K);
    const turn = m.completeTurn();
    expect(turn).toBeCloseTo(COST_100K, 10);
    const snap = m.snapshot();
    expect(snap.sessionCostUsd).toBeCloseTo(COST_100K, 10);
    expect(snap.turnCostUsd).toBe(0);
    expect(snap.turns).toBe(1);
  });

  it("treats a growing reported figure as cumulative", () => {
    const m = new CostMeter("claude-haiku-4-5");
    m.addUsage(USAGE_100K);
    const turn1 = m.completeTurn(0.03);
    expect(turn1).toBeCloseTo(0.03, 10);
    m.addUsage(USAGE_100K);
    const turn2 = m.completeTurn(0.05); // cumulative: 0.05 total
    expect(turn2).toBeCloseTo(0.02, 10);
    expect(m.snapshot().sessionCostUsd).toBeCloseTo(0.05, 10);
  });

  it("treats a smaller reported figure as per-turn", () => {
    const m = new CostMeter("claude-haiku-4-5");
    m.completeTurn(0.03);
    m.completeTurn(0.02); // 0.02 < 0.03 → per-turn
    expect(m.snapshot().sessionCostUsd).toBeCloseTo(0.05, 10);
  });

  it("keeps carried-over spend from a resumed session", () => {
    const m = new CostMeter("claude-haiku-4-5", 0.1);
    expect(m.snapshot().sessionCostUsd).toBeCloseTo(0.1, 10);
    m.completeTurn(0.03); // cumulative for THIS query only
    expect(m.snapshot().sessionCostUsd).toBeCloseTo(0.13, 10);
  });

  it("rebases after crash recovery so a new query's cumulative figure adds on", () => {
    const m = new CostMeter("claude-haiku-4-5");
    m.completeTurn(0.04);
    m.rebaseQuery(); // new query() against same session
    m.completeTurn(0.03); // cumulative within the new query
    expect(m.snapshot().sessionCostUsd).toBeCloseTo(0.07, 10);
  });

  it("tracks token totals including cache", () => {
    const m = new CostMeter("claude-haiku-4-5");
    m.addUsage({
      inputTokens: 10,
      outputTokens: 20,
      cacheReadTokens: 30,
      cacheWriteTokens: 40,
    });
    expect(m.snapshot().tokens).toEqual({
      input: 10,
      output: 20,
      cacheRead: 30,
      cacheWrite: 40,
    });
  });
});
