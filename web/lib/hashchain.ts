// Browser twin of src/cost/hashchain.ts. The canonical serialization is a wire
// contract: it must hash byte-for-byte like the CLI (tests/webParity.test.ts
// pins this), so an exported ledger verifies the same everywhere.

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

export async function computeHash(rec: ChainableRecord, prevHash: string): Promise<string> {
  const bytes = new TextEncoder().encode(canonicalize(rec, prevHash));
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export interface ChainVerification {
  valid: boolean;
  brokenAt: number;
  chainedCount: number;
}

export async function verifyChain(records: (ChainableRecord & { prevHash?: string; hash?: string })[]): Promise<ChainVerification> {
  let prev: string | null = null;
  let chainedCount = 0;
  for (let i = 0; i < records.length; i++) {
    const r = records[i];
    if (r.hash === undefined || r.prevHash === undefined) {
      if (prev !== null) return { valid: false, brokenAt: i, chainedCount };
      continue;
    }
    if (r.prevHash !== (prev ?? GENESIS_HASH)) return { valid: false, brokenAt: i, chainedCount };
    if ((await computeHash(r, r.prevHash)) !== r.hash) return { valid: false, brokenAt: i, chainedCount };
    prev = r.hash;
    chainedCount++;
  }
  return { valid: true, brokenAt: -1, chainedCount };
}
