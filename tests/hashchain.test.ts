import { describe, expect, it } from "vitest";
import {
  GENESIS_HASH,
  canonicalize,
  computeHash,
  verifyChain,
  type ChainableRecord,
} from "../src/cost/hashchain.js";

const base: ChainableRecord = {
  ts: "2026-07-14T00:00:00.000Z",
  projectDir: "/p",
  sessionId: "s1",
  model: "claude-haiku-4-5",
  usage: { input: 100, output: 50, cacheRead: 0, cacheWrite: 0 },
  costUsd: 0.0015,
};

/** Build a validly-chained sequence from content-only records. */
function chain(recs: ChainableRecord[]) {
  let prev = GENESIS_HASH;
  return recs.map((r) => {
    const hash = computeHash(r, prev);
    const out = { ...r, prevHash: prev, hash };
    prev = hash;
    return out;
  });
}

describe("hash chain", () => {
  it("is deterministic across calls", () => {
    expect(computeHash(base, GENESIS_HASH)).toBe(computeHash(base, GENESIS_HASH));
  });

  it("pins the canonical serialization (wire contract with the cloud verifier)", () => {
    // If this vector changes, the CLI and cloud verifier will disagree — bump
    // the schema version and update both sides deliberately.
    expect(canonicalize(base, GENESIS_HASH)).toBe(
      '["2026-07-14T00:00:00.000Z","/p","s1","claude-haiku-4-5",100,50,0,0,"0.00150000",' +
        `"${GENESIS_HASH}"]`,
    );
  });

  it("changing any field changes the hash", () => {
    const a = computeHash(base, GENESIS_HASH);
    const b = computeHash({ ...base, costUsd: 0.0016 }, GENESIS_HASH);
    expect(a).not.toBe(b);
  });

  it("verifies an intact chain", () => {
    const v = verifyChain(chain([base, { ...base, costUsd: 0.02 }, { ...base, costUsd: 0.03 }]));
    expect(v.valid).toBe(true);
    expect(v.brokenAt).toBe(-1);
    expect(v.chainedCount).toBe(3);
  });

  it("detects a tampered record", () => {
    const c = chain([base, { ...base, costUsd: 0.02 }, { ...base, costUsd: 0.03 }]);
    c[1] = { ...c[1], costUsd: 0.99 }; // edit cost but keep the old hash
    const v = verifyChain(c);
    expect(v.valid).toBe(false);
    expect(v.brokenAt).toBe(1);
  });

  it("detects a reordered chain", () => {
    const c = chain([base, { ...base, costUsd: 0.02 }, { ...base, costUsd: 0.03 }]);
    [c[1], c[2]] = [c[2], c[1]];
    expect(verifyChain(c).valid).toBe(false);
  });

  it("detects a deleted record (broken linkage)", () => {
    const c = chain([base, { ...base, costUsd: 0.02 }, { ...base, costUsd: 0.03 }]);
    c.splice(1, 1); // remove the middle record
    expect(verifyChain(c).valid).toBe(false);
  });

  it("treats leading legacy records as a pre-chain prefix", () => {
    const legacy = { ...base }; // no prevHash/hash
    const chained = chain([{ ...base, costUsd: 0.02 }]);
    const v = verifyChain([legacy, ...chained]);
    expect(v.valid).toBe(true);
    expect(v.chainedCount).toBe(1);
  });

  it("rejects a legacy record that appears after the chain started", () => {
    const chained = chain([base]);
    const v = verifyChain([...chained, { ...base, costUsd: 0.02 }]);
    expect(v.valid).toBe(false);
  });
});
