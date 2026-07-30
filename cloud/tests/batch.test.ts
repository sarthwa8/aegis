import { describe, expect, it } from "vitest";
import { GENESIS_HASH, computeHash, canonicalize, type ChainableRecord } from "../src/domain/hashchain.js";
import { verifyBatch, type SyncBatch, type SyncRecord } from "../src/domain/batch.js";

const content: ChainableRecord = {
  ts: "2026-07-14T00:00:00.000Z",
  projectDir: "/p",
  sessionId: "s1",
  model: "claude-haiku-4-5",
  usage: { input: 100, output: 50, cacheRead: 0, cacheWrite: 0 },
  costUsd: 0.0015,
};

// The SAME vector pinned in the CLI's hashchain.test.ts — proves both sides
// hash identically. If this fails, the CLI and cloud have drifted.
it("agrees with the CLI on the canonical serialization", () => {
  expect(canonicalize(content, GENESIS_HASH)).toBe(
    '["2026-07-14T00:00:00.000Z","/p","s1","claude-haiku-4-5",100,50,0,0,"0.00150000",' +
      `"${GENESIS_HASH}"]`,
  );
});

function chainedRecords(costs: number[], start = GENESIS_HASH): SyncRecord[] {
  let prev = start;
  return costs.map((costUsd) => {
    const c = { ...content, costUsd };
    const hash = computeHash(c, prev);
    const rec: SyncRecord = { ...c, prevHash: prev, hash };
    prev = hash;
    return rec;
  });
}

function batch(records: SyncRecord[], prevHead: string): SyncBatch {
  return { orgId: "org1", deviceId: "dev1", developer: "a@co", prevHead, records };
}

describe("verifyBatch", () => {
  it("accepts a first batch from genesis", () => {
    const b = batch(chainedRecords([0.01, 0.02]), GENESIS_HASH);
    const v = verifyBatch(b, null);
    expect(v.ok).toBe(true);
    if (v.ok) {
      expect(v.recordCount).toBe(2);
      expect(v.newHead).toBe(b.records[1].hash);
    }
  });

  it("accepts a continuation batch from the stored head", () => {
    const first = chainedRecords([0.01, 0.02]);
    const head = first[1].hash;
    const second = batch(chainedRecords([0.03], head), head);
    const v = verifyBatch(second, head);
    expect(v.ok).toBe(true);
  });

  it("rejects a batch whose prevHead doesn't match the stored head (gap/fork)", () => {
    const b = batch(chainedRecords([0.01]), "deadbeef");
    const v = verifyBatch(b, "somethingelse");
    expect(v).toEqual({ ok: false, reason: "chain_head_mismatch" });
  });

  it("rejects a batch with a tampered record", () => {
    const recs = chainedRecords([0.01, 0.02]);
    recs[1] = { ...recs[1], costUsd: 9.99 }; // edit cost, keep old hash
    const v = verifyBatch(batch(recs, GENESIS_HASH), null);
    expect(v.ok).toBe(false);
    if (!v.ok) {
      expect(v.reason).toBe("chain_broken");
      expect(v.brokenAt).toBe(1);
    }
  });

  it("rejects an internally-broken continuation (first record doesn't chain to head)", () => {
    // records chained from GENESIS, but submitted claiming a non-genesis head
    const recs = chainedRecords([0.01]);
    const v = verifyBatch(batch(recs, "abc"), "abc");
    expect(v.ok).toBe(false);
  });
});
