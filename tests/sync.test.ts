import { describe, expect, it } from "vitest";
import { selectUnsynced } from "../src/cloud/sync.js";
import { GENESIS_HASH } from "../src/cost/hashchain.js";
import type { LedgerRecord } from "../src/cost/ledger.js";

function rec(hash: string, prevHash: string): LedgerRecord {
  return {
    ts: "2026-07-14T00:00:00Z",
    projectDir: "/p",
    sessionId: "s",
    model: "m",
    usage: { input: 1, output: 1, cacheRead: 0, cacheWrite: 0 },
    costUsd: 0.01,
    prevHash,
    hash,
  };
}

const chain = [rec("h1", GENESIS_HASH), rec("h2", "h1"), rec("h3", "h2")];

describe("selectUnsynced", () => {
  it("returns all chained records from genesis when nothing synced", () => {
    const sel = selectUnsynced(chain);
    expect(sel.prevHead).toBe(GENESIS_HASH);
    expect(sel.records.map((r) => r.hash)).toEqual(["h1", "h2", "h3"]);
    expect(sel.resynced).toBe(false);
  });

  it("returns only records after the last synced hash", () => {
    const sel = selectUnsynced(chain, "h1");
    expect(sel.prevHead).toBe("h1");
    expect(sel.records.map((r) => r.hash)).toEqual(["h2", "h3"]);
  });

  it("returns nothing when fully synced", () => {
    const sel = selectUnsynced(chain, "h3");
    expect(sel.records).toEqual([]);
    expect(sel.prevHead).toBe("h3");
  });

  it("full re-sync from genesis when the last synced hash is missing", () => {
    const sel = selectUnsynced(chain, "unknown-hash");
    expect(sel.prevHead).toBe(GENESIS_HASH);
    expect(sel.records.map((r) => r.hash)).toEqual(["h1", "h2", "h3"]);
    expect(sel.resynced).toBe(true);
  });

  it("ignores unchained (legacy) records", () => {
    const legacy = { ...rec("", ""), prevHash: undefined, hash: undefined } as LedgerRecord;
    const sel = selectUnsynced([legacy, ...chain]);
    expect(sel.records.map((r) => r.hash)).toEqual(["h1", "h2", "h3"]);
  });
});
