// Pure selection logic for `aegis sync`: given the local hash-chained ledger
// and the hash we last pushed, work out exactly which records still need to go
// up and what chain head they continue from. Kept pure so it's unit-tested
// without any network.

import { GENESIS_HASH } from "../cost/hashchain.js";
import type { LedgerRecord } from "../cost/ledger.js";

export interface UnsyncedSelection {
  /** Chain head the batch continues from (server must be at this head). */
  prevHead: string;
  /** Chained records to push, in order. */
  records: LedgerRecord[];
  /** True if lastSyncedHash was given but not found — a full re-sync from genesis. */
  resynced: boolean;
}

/**
 * Records after `lastSyncedHash`, in chain order. Only chained records (those
 * with a hash) are eligible. If `lastSyncedHash` is absent, everything chained
 * is unsynced. If it's given but not present in the ledger (e.g. the file was
 * repaired), fall back to a full re-sync from genesis and flag it.
 */
export function selectUnsynced(records: LedgerRecord[], lastSyncedHash?: string): UnsyncedSelection {
  const chained = records.filter((r) => r.hash);

  if (!lastSyncedHash || lastSyncedHash === GENESIS_HASH) {
    return { prevHead: GENESIS_HASH, records: chained, resynced: false };
  }

  const idx = chained.findIndex((r) => r.hash === lastSyncedHash);
  if (idx === -1) {
    return { prevHead: GENESIS_HASH, records: chained, resynced: true };
  }
  return { prevHead: lastSyncedHash, records: chained.slice(idx + 1), resynced: false };
}
