// Tamper-evident hash chaining for the spend ledger.
//
// Each record commits to the one before it: hash = SHA-256(canonical content
// + prevHash). Change any past record's cost and every hash after it fails to
// recompute — so an exported spend report can be verified by a third party
// (e.g. the cloud ingest service, or finance) without trusting the exporter.
//
// The canonical serialization here is the shared contract between the CLI
// (writer) and the cloud verifier; both MUST hash bytes identically. The
// vector test pins it so the two implementations can't silently drift.

import { createHash } from "node:crypto";

export const GENESIS_HASH = "0".repeat(64);

/** The content fields a record commits to (everything except the hashes). */
export interface ChainableRecord {
  ts: string;
  projectDir: string;
  sessionId: string;
  model: string;
  usage: { input: number; output: number; cacheRead: number; cacheWrite: number };
  costUsd: number;
}

/**
 * Canonical serialization: fixed key order, fixed number formatting. This is a
 * wire contract — do not reorder keys or change formatting without bumping the
 * ledger schema version and updating the vector test.
 */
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
    // Cost to a fixed precision so float formatting can't vary across runtimes.
    rec.costUsd.toFixed(8),
    prevHash,
  ]);
}

export function computeHash(rec: ChainableRecord, prevHash: string): string {
  return createHash("sha256").update(canonicalize(rec, prevHash)).digest("hex");
}

export interface ChainVerification {
  valid: boolean;
  /** Index of the first record that fails to verify, or -1 when the chain is intact. */
  brokenAt: number;
  /** Number of records that carry chain fields (were verified). */
  chainedCount: number;
}

/**
 * Verify a sequence of records. Records may carry `prevHash`/`hash`; legacy
 * records without them are treated as a pre-chain prefix and skipped (the chain
 * is verified from the first record that has a hash). Within the chained
 * region, each record's prevHash must equal the previous record's hash and its
 * own hash must recompute.
 */
export function verifyChain(
  records: (ChainableRecord & { prevHash?: string; hash?: string })[],
): ChainVerification {
  let prev: string | null = null;
  let chainedCount = 0;
  for (let i = 0; i < records.length; i++) {
    const r = records[i];
    if (r.hash === undefined || r.prevHash === undefined) {
      // Legacy/unchained record. Allowed only before the chain starts.
      if (prev !== null) return { valid: false, brokenAt: i, chainedCount };
      continue;
    }
    const expectedPrev = prev ?? GENESIS_HASH;
    if (r.prevHash !== expectedPrev) return { valid: false, brokenAt: i, chainedCount };
    if (computeHash(r, r.prevHash) !== r.hash) return { valid: false, brokenAt: i, chainedCount };
    prev = r.hash;
    chainedCount++;
  }
  return { valid: true, brokenAt: -1, chainedCount };
}
