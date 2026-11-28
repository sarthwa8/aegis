import { afterEach, describe, expect, it } from "vitest";
import {
  costUSD,
  isUnpriced,
  resolveRate,
  setPricingOverrides,
} from "../src/cost/pricing.js";

afterEach(() => setPricingOverrides({}));

describe("pricing lookup", () => {
  it("prices an exact model id", () => {
    // claude-haiku-4-5: $1 in / $5 out per MTok
    const cost = costUSD("claude-haiku-4-5", {
      inputTokens: 1_000_000,
      outputTokens: 1_000_000,
    });
    expect(cost).toBeCloseTo(6.0, 10);
  });

  it("prices dated ids by longest prefix", () => {
    const dated = costUSD("claude-haiku-4-5-20251001", {
      inputTokens: 500_000,
      outputTokens: 100_000,
    });
    const bare = costUSD("claude-haiku-4-5", {
      inputTokens: 500_000,
      outputTokens: 100_000,
    });
    expect(dated).toBeCloseTo(bare, 10);
  });

  it("never lets a shorter sibling shadow a longer prefix", () => {
    setPricingOverrides({
      "x-flash": { in: 100, out: 100, cacheRead: 10, cacheWrite: 125 },
      "x-flash-lite": { in: 1, out: 1, cacheRead: 0.1, cacheWrite: 1.25 },
    });
    // x-flash-lite-preview must price as x-flash-lite, not x-flash.
    const cost = costUSD("x-flash-lite-preview", {
      inputTokens: 1_000_000,
      outputTokens: 0,
    });
    expect(cost).toBeCloseTo(1.0, 10);
  });

  it("treats unknown models as unpriced, costing 0", () => {
    expect(resolveRate("totally-unknown-model")).toBeUndefined();
    expect(isUnpriced("totally-unknown-model")).toBe(true);
    expect(
      costUSD("totally-unknown-model", { inputTokens: 1e6, outputTokens: 1e6 }),
    ).toBe(0);
  });

  it("prices cache reads and writes", () => {
    // haiku: cacheRead = 0.1 * $1, cacheWrite = 1.25 * $1 per MTok
    const cost = costUSD("claude-haiku-4-5", {
      inputTokens: 0,
      outputTokens: 0,
      cacheReadTokens: 1_000_000,
      cacheWriteTokens: 1_000_000,
    });
    expect(cost).toBeCloseTo(0.1 + 1.25, 10);
  });

  it.each([
    ["claude-opus-5-5", 4, 20],
    ["claude-opus-5", 5, 25],
    ["claude-sonnet-5-5", 2, 10],
    ["claude-sonnet-5", 2, 10],
    ["claude-haiku-5-5", 0.1, 0.5],
    ["claude-fable-5-2", 8, 40],
    ["claude-fable-5-1", 10, 50],
  ])("prices %s at $%s in / $%s out per MTok", (model, inRate, outRate) => {
    expect(resolveRate(model)).toMatchObject({ in: inRate, out: outRate });
  });

  it("never prices a point release as its parent family", () => {
    expect(resolveRate("claude-opus-5-5")?.in).not.toBe(resolveRate("claude-opus-5")?.in);
    expect(resolveRate("claude-fable-5-2")?.in).not.toBe(resolveRate("claude-fable-5")?.in);
  });

  it("uses the published cache-read rate where it departs from 10% of input", () => {
    expect(resolveRate("claude-opus-5-5")?.cacheRead).toBe(0.2);
    expect(resolveRate("claude-sonnet-5-5")?.cacheRead).toBe(0.1);
  });
});
