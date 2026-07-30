import { describe, expect, it } from "vitest";
import { rollup, totalSpend, developerSpendSince, type StoredSpend } from "../src/domain/aggregate.js";

const recs: StoredSpend[] = [
  { developer: "a@co", projectDir: "/x", model: "sonnet", ts: "2026-07-14T09:00:00Z", costUsd: 0.10, inputTokens: 100, outputTokens: 20 },
  { developer: "a@co", projectDir: "/x", model: "haiku", ts: "2026-07-14T10:00:00Z", costUsd: 0.02, inputTokens: 50, outputTokens: 10 },
  { developer: "b@co", projectDir: "/y", model: "sonnet", ts: "2026-07-13T10:00:00Z", costUsd: 0.30, inputTokens: 300, outputTokens: 60 },
];

describe("rollup", () => {
  it("groups by developer, sorted by spend desc", () => {
    const r = rollup(recs, "developer");
    expect(r.map((x) => x.key)).toEqual(["b@co", "a@co"]);
    expect(r[1].costUsd).toBeCloseTo(0.12, 6);
    expect(r[1].turns).toBe(2);
  });

  it("groups by model", () => {
    const r = rollup(recs, "model");
    const sonnet = r.find((x) => x.key === "sonnet");
    expect(sonnet?.costUsd).toBeCloseTo(0.40, 6);
  });

  it("groups by day", () => {
    const r = rollup(recs, "day");
    expect(r.map((x) => x.key).sort()).toEqual(["2026-07-13", "2026-07-14"]);
  });
});

describe("totals", () => {
  it("sums all spend", () => {
    expect(totalSpend(recs)).toBeCloseTo(0.42, 6);
  });

  it("sums one developer's spend since a cutoff", () => {
    const since = Date.parse("2026-07-14T00:00:00Z");
    expect(developerSpendSince(recs, "a@co", since)).toBeCloseTo(0.12, 6);
    expect(developerSpendSince(recs, "b@co", since)).toBe(0); // b's spend was the 13th
  });
});
