import { describe, expect, it } from "vitest";
import { approxTokens, ceilings, typicalFromLedger } from "../src/cost/estimate.js";
import type { LedgerRecord } from "../src/cost/ledger.js";

describe("ceilings", () => {
  it("matches the closed-form no-cache bound", () => {
    // haiku-4-5 ($1 in / $5 out), 2 turns, base 1000, out 100, overhead 500:
    // turn 0 input 1000, turn 1 input 1000 + 600 → 2600 in, 200 out.
    const c = ceilings({ model: "claude-haiku-4-5", maxTurns: 2, baseContextTokens: 1000, maxOutputTokensPerTurn: 100 });
    expect(c?.noCacheUsd).toBeCloseTo((2600 * 1 + 200 * 5) / 1e6, 12);
  });

  it("bills the re-sent prefix at the cache-read rate when caching", () => {
    // turn 0: 1000 fresh @1.25; turn 1: 600 fresh @1.25 + 1000 resent @0.1
    const c = ceilings({ model: "claude-haiku-4-5", maxTurns: 2, baseContextTokens: 1000, maxOutputTokensPerTurn: 100 });
    expect(c?.cachedUsd).toBeCloseTo((1600 * 1.25 + 1000 * 0.1 + 200 * 5) / 1e6, 12);
  });

  it("makes caching dramatically cheaper over a long session", () => {
    const c = ceilings({ model: "claude-opus-5-5", maxTurns: 15 })!;
    expect(c.cachedUsd).toBeLessThan(c.noCacheUsd / 2);
  });

  it("grows with the prompt", () => {
    const small = ceilings({ model: "claude-sonnet-5-5", maxTurns: 5, promptTokens: 10 })!;
    const big = ceilings({ model: "claude-sonnet-5-5", maxTurns: 5, promptTokens: 50_000 })!;
    expect(big.noCacheUsd).toBeGreaterThan(small.noCacheUsd);
  });

  it("returns undefined for a model with no price", () => {
    expect(ceilings({ model: "mystery-model", maxTurns: 3 })).toBeUndefined();
  });
});

describe("typicalFromLedger", () => {
  const rec = (sessionId: string, costUsd: number, projectDir = "/p", model = "m"): LedgerRecord => ({
    ts: "2026-11-01T00:00:00.000Z",
    projectDir,
    sessionId,
    model,
    usage: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
    costUsd,
  });

  it("summarizes per-session cost and turn counts for this project and model", () => {
    const records = [
      rec("a", 0.1), rec("a", 0.1), // 0.2 over 2 turns
      rec("b", 0.5), // 0.5 over 1 turn
      rec("c", 0.05), rec("c", 0.05), rec("c", 0.05), // 0.15 over 3 turns
      rec("x", 9, "/elsewhere"),
      rec("y", 9, "/p", "other-model"),
    ];
    const t = typicalFromLedger(records, "/p", "m")!;
    expect(t.sessions).toBe(3);
    expect(t.medianSessionUsd).toBeCloseTo(0.2, 10);
    expect(t.p90SessionUsd).toBeCloseTo(0.5, 10);
    expect(t.medianTurns).toBe(2);
    expect(t.p90Turns).toBe(3);
  });

  it("returns undefined without history", () => {
    expect(typicalFromLedger([], "/p")).toBeUndefined();
  });
});

describe("approxTokens", () => {
  it("estimates about four characters per token", () => {
    expect(approxTokens("a".repeat(400))).toBe(100);
  });
});
