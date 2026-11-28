import { describe, expect, it } from "vitest";
import { CostMeter } from "../src/cost/meter.js";

// claude-haiku-4-5: $1/MTok in, $5/MTok out → 100k in + 100k out = $0.60
const USAGE_100K = { inputTokens: 100_000, outputTokens: 100_000 };
const COST_100K = 0.6;

describe("CostMeter", () => {
  it("counts an API message once even when the SDK re-sends it per content block", () => {
    const m = new CostMeter("claude-haiku-4-5");
    m.addUsage(USAGE_100K, "msg_1"); // text block
    m.addUsage(USAGE_100K, "msg_1"); // tool_use block, same API message
    expect(m.turnCostUsd()).toBeCloseTo(COST_100K, 10);
    expect(m.snapshot().tokens.input).toBe(100_000);
  });

  it("lets a later figure for the same message replace the earlier one", () => {
    const m = new CostMeter("claude-haiku-4-5");
    m.addUsage({ inputTokens: 100_000, outputTokens: 0 }, "msg_1");
    m.addUsage(USAGE_100K, "msg_1");
    expect(m.turnCostUsd()).toBeCloseTo(COST_100K, 10);
  });

  it("sums distinct messages within a turn", () => {
    const m = new CostMeter("claude-haiku-4-5");
    m.addUsage(USAGE_100K, "msg_1");
    m.addUsage(USAGE_100K, "msg_2");
    m.addUsage(USAGE_100K); // no id: always additive
    expect(m.liveSessionCostUsd()).toBeCloseTo(3 * COST_100K, 10);
  });

  it("rolls provisional cost into the session when no report arrives", () => {
    const m = new CostMeter("claude-haiku-4-5");
    m.addUsage(USAGE_100K, "msg_1");
    const turn = m.completeTurn();
    expect(turn).toBeCloseTo(COST_100K, 10);
    const snap = m.snapshot();
    expect(snap.sessionCostUsd).toBeCloseTo(COST_100K, 10);
    expect(snap.turnCostUsd).toBe(0);
    expect(snap.turns).toBe(1);
  });

  it("turns the SDK's cumulative total into per-turn deltas", () => {
    const m = new CostMeter("claude-haiku-4-5");
    expect(m.completeTurn(0.03)).toBeCloseTo(0.03, 10);
    expect(m.completeTurn(0.05)).toBeCloseTo(0.02, 10);
    expect(m.completeTurn(0.09)).toBeCloseTo(0.04, 10);
    expect(m.snapshot().sessionCostUsd).toBeCloseTo(0.09, 10);
  });

  it("does not double count a resumed session whose first result includes history", () => {
    // $1.00 already spent; the SDK's first result folds it in: 1.00 + 0.006.
    const m = new CostMeter("claude-haiku-4-5", 1.0);
    m.addUsage({ inputTokens: 1_000, outputTokens: 1_000 }, "msg_1"); // $0.006 locally
    const turn = m.completeTurn(1.006);
    expect(turn).toBeCloseTo(0.006, 10);
    expect(m.snapshot().sessionCostUsd).toBeCloseTo(1.006, 10);
    expect(m.completeTurn(1.016)).toBeCloseTo(0.01, 10);
  });

  it("adds a resumed session's fresh figure when history is not included", () => {
    const m = new CostMeter("claude-haiku-4-5", 1.0);
    m.addUsage({ inputTokens: 1_000, outputTokens: 1_000 }, "msg_1");
    expect(m.completeTurn(0.006)).toBeCloseTo(0.006, 10);
    expect(m.snapshot().sessionCostUsd).toBeCloseTo(1.006, 10);
  });

  it("rebases after crash recovery, keeping unfinished spend", () => {
    const m = new CostMeter("claude-haiku-4-5");
    m.completeTurn(0.04);
    m.addUsage(USAGE_100K, "msg_crashed"); // turn dies before its result
    m.rebaseQuery();
    expect(m.snapshot().sessionCostUsd).toBeCloseTo(0.04 + COST_100K, 10);
    expect(m.completeTurn(0.03)).toBeCloseTo(0.03, 10); // new query, fresh figure
  });

  it("falls back to local pricing when a result carries a zeroed total", () => {
    const m = new CostMeter("claude-haiku-4-5");
    m.addUsage(USAGE_100K, "msg_1");
    expect(m.completeTurn(0)).toBeCloseTo(COST_100K, 10);
  });

  it("reports spend added this run separately from carried-over spend", () => {
    const m = new CostMeter("claude-haiku-4-5", 2.5);
    m.completeTurn(0.25);
    expect(m.spentThisRunUsd()).toBeCloseTo(0.25, 10);
  });

  it("tracks token totals including cache", () => {
    const m = new CostMeter("claude-haiku-4-5");
    m.addUsage({ inputTokens: 10, outputTokens: 20, cacheReadTokens: 30, cacheWriteTokens: 40 }, "a");
    expect(m.snapshot().tokens).toEqual({ input: 10, output: 20, cacheRead: 30, cacheWrite: 40 });
  });
});
