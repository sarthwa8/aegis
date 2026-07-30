// A sync batch: what the CLI pushes to the ingest endpoint. The server verifies
// the batch continues the device's stored chain head and that the internal
// chain is intact — only then does spend get recorded. This is what lets an
// org trust aggregated spend without trusting each developer's machine.

import { z } from "zod";
import { GENESIS_HASH, verifyChainFrom } from "./hashchain.js";

export const SyncRecordSchema = z.object({
  ts: z.string(),
  projectDir: z.string(),
  sessionId: z.string(),
  model: z.string(),
  usage: z.object({
    input: z.number().nonnegative(),
    output: z.number().nonnegative(),
    cacheRead: z.number().nonnegative(),
    cacheWrite: z.number().nonnegative(),
  }),
  costUsd: z.number().nonnegative(),
  prevHash: z.string(),
  hash: z.string(),
});
export type SyncRecord = z.infer<typeof SyncRecordSchema>;

export const SyncBatchSchema = z.object({
  orgId: z.string().min(1),
  deviceId: z.string().min(1),
  developer: z.string().min(1),
  /** The chain head this batch continues from (GENESIS on the first sync). */
  prevHead: z.string(),
  records: z.array(SyncRecordSchema).min(1).max(5000),
});
export type SyncBatch = z.infer<typeof SyncBatchSchema>;

export type BatchRejectionReason =
  | "chain_head_mismatch" // batch.prevHead != the server's stored head → gap or fork
  | "chain_broken"; // internal record chain doesn't verify

export type BatchVerdict =
  | { ok: true; newHead: string; recordCount: number }
  | { ok: false; reason: BatchRejectionReason; brokenAt?: number };

/**
 * Verify a batch against the device's stored head. Pure — the caller supplies
 * `storedHead` (null when this device has never synced) and persists newHead on
 * success. Idempotent replays are the caller's concern (dedupe by record hash).
 */
export function verifyBatch(batch: SyncBatch, storedHead: string | null): BatchVerdict {
  const expectedStart = storedHead ?? GENESIS_HASH;
  if (batch.prevHead !== expectedStart) {
    return { ok: false, reason: "chain_head_mismatch" };
  }
  const result = verifyChainFrom(batch.records, expectedStart);
  if (!result.valid) {
    return { ok: false, reason: "chain_broken", brokenAt: result.brokenAt };
  }
  return { ok: true, newHead: result.head, recordCount: batch.records.length };
}
