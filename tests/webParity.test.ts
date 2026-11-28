// The web Spend Explorer verifies ledgers in the browser with WebCrypto. Its
// hash chain must match the CLI's byte for byte, or a ledger that passes
// `aegis doctor` would show as tampered on the web.

import { describe, expect, it } from "vitest";
import { GENESIS_HASH, computeHash as cliHash, verifyChain as cliVerify } from "../src/cost/hashchain.js";
import { computeHash as webHash, verifyChain as webVerify } from "../web/lib/hashchain.js";

const records = [
  { ts: "2026-11-01T10:00:00.000Z", projectDir: "/p", sessionId: "s", model: "claude-opus-5-5", usage: { input: 10, output: 20, cacheRead: 30, cacheWrite: 40 }, costUsd: 0.1234567891 },
  { ts: "2026-11-01T10:05:00.000Z", projectDir: "/p ü", sessionId: "s", model: "claude-sonnet-5-5", usage: { input: 0, output: 1, cacheRead: 0, cacheWrite: 0 }, costUsd: 0 },
  { ts: "2026-11-02T00:00:00.000Z", projectDir: "C:\\work\\api", sessionId: "s2", model: "x", usage: { input: 1e6, output: 2e6, cacheRead: 3, cacheWrite: 4 }, costUsd: 12.5 },
];

describe("web and CLI hash chains", () => {
  it("hash identically", async () => {
    let prev = GENESIS_HASH;
    for (const r of records) {
      const cli = cliHash(r, prev);
      expect(await webHash(r, prev)).toBe(cli);
      prev = cli;
    }
  });

  it("agree on valid and tampered ledgers", async () => {
    let prev = GENESIS_HASH;
    const chained = records.map((r) => {
      const hash = cliHash(r, prev);
      const out = { ...r, prevHash: prev, hash };
      prev = hash;
      return out;
    });
    expect(await webVerify(chained)).toEqual(cliVerify(chained));
    const tampered = chained.map((r, i) => (i === 1 ? { ...r, costUsd: 99 } : r));
    expect(await webVerify(tampered)).toEqual(cliVerify(tampered));
    expect(cliVerify(tampered)).toMatchObject({ valid: false, brokenAt: 1 });
  });
});
