// Server-side copy of the ledger hash chain. This MUST hash bytes identically
// to the CLI's src/cost/hashchain.ts — the canonical serialization is a wire
// contract. Both sides pin the same vector in their tests; if you change one,
// change both and bump the ledger schema version.

import { createHash } from "node:crypto";

export const GENESIS_HASH = "0".repeat(64);

export interface ChainableRecord {
  ts: string;
  projectDir: string;
  sessionId: string;
  model: string;
  usage: { input: number; output: number; cacheRead: number; cacheWrite: number };
  costUsd: number;
}

export function canonicalize(rec: ChainableRecord, prevHash: string): string {
  return JSON.stringify([
    rec.ts,
    rec.projectDir,
    rec.sessionId,
    rec.model,
    rec.usage.input,
    rec.usage.output,
    rec.usage.cacheRead,
    rec.usage.cacheWrite,
    rec.costUsd.toFixed(8),
    prevHash,
  ]);
}

export function computeHash(rec: ChainableRecord, prevHash: string): string {
  return createHash("sha256").update(canonicalize(rec, prevHash)).digest("hex");
}

export interface ChainVerification {
  valid: boolean;
  brokenAt: number;
  /** The head hash after the last verified record (for advancing stored state). */
  head: string;
}

/**
 * Verify that `records` form an unbroken chain starting from `startHash` (the
 * server's stored head for this device, or GENESIS for the first batch). Every
 * record here must be chained — the server never accepts unchained records.
 */
export function verifyChainFrom(
  records: (ChainableRecord & { prevHash?: string; hash?: string })[],
  startHash: string,
): ChainVerification {
  let prev = startHash;
  for (let i = 0; i < records.length; i++) {
    const r = records[i];
    if (r.hash === undefined || r.prevHash === undefined) return { valid: false, brokenAt: i, head: prev };
    if (r.prevHash !== prev) return { valid: false, brokenAt: i, head: prev };
    if (computeHash(r, r.prevHash) !== r.hash) return { valid: false, brokenAt: i, head: prev };
    prev = r.hash;
  }
  return { valid: true, brokenAt: -1, head: prev };
}
