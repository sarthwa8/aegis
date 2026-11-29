// Append-only spend ledger: one JSONL record per completed turn.
//
// Durability contract:
//  - Appends use O_APPEND (Node 'a' flag), so concurrent writers from separate
//    terminals never interleave within a line.
//  - Chaining is read-last-hash-then-append, so it runs under an advisory lock:
//    two sessions finishing a turn together must not both chain onto the same
//    record, which would read as tampering forever after.
//  - A crash mid-write leaves at most one torn trailing line; readLedger
//    quarantines it (and any hand-corrupted line) instead of failing the report.
//  - Every record carries a schema version `v` so future formats can migrate.

import fs from "node:fs";
import path from "node:path";
import { LedgerRecordSchema, SCHEMA_VERSION, type LedgerRecord } from "../config/schema.js";
import { withLock } from "../config/io.js";
import { GENESIS_HASH, computeHash, verifyChain, type ChainVerification } from "./hashchain.js";

export type { LedgerRecord } from "../config/schema.js";
export type { ChainVerification } from "./hashchain.js";

const TAIL_BYTES = 64 * 1024;

export function appendRecord(file: string, rec: LedgerRecord): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  withLock(
    file,
    () => {
      const prevHash = lastRecordHash(file);
      const hash = computeHash(rec, prevHash);
      const stamped: LedgerRecord = { v: SCHEMA_VERSION, ...rec, prevHash, hash };
      // Self-heal: if a previous write was torn by a crash (no trailing newline),
      // a naive append would concatenate onto it and corrupt THIS record too.
      const prefix = needsLeadingNewline(file) ? "\n" : "";
      fs.appendFileSync(file, prefix + JSON.stringify(stamped) + "\n", "utf8");
    },
    { retries: 500 },
  );
}

/** Hash of the last chained record in the ledger, or GENESIS if there is none. */
function lastRecordHash(file: string): string {
  let size: number;
  try {
    size = fs.statSync(file).size;
  } catch {
    return GENESIS_HASH;
  }
  if (size > TAIL_BYTES) {
    const fromTail = lastHashIn(readTail(file, size));
    if (fromTail) return fromTail;
  }
  const { records } = readLedger(file);
  for (let i = records.length - 1; i >= 0; i--) {
    if (records[i].hash) return records[i].hash as string;
  }
  return GENESIS_HASH;
}

function readTail(file: string, size: number): string {
  const fd = fs.openSync(file, "r");
  try {
    const buf = Buffer.alloc(TAIL_BYTES);
    fs.readSync(fd, buf, 0, TAIL_BYTES, size - TAIL_BYTES);
    const text = buf.toString("utf8");
    // Drop the first (likely partial) line.
    return text.slice(text.indexOf("\n") + 1);
  } finally {
    fs.closeSync(fd);
  }
}

function lastHashIn(text: string): string | undefined {
  const lines = text.split("\n");
  for (let i = lines.length - 1; i >= 0; i--) {
    const line = lines[i].trim();
    if (!line) continue;
    try {
      const parsed = LedgerRecordSchema.safeParse(JSON.parse(line));
      if (parsed.success && parsed.data.hash) return parsed.data.hash;
    } catch {
      // torn or corrupt line; keep scanning backwards
    }
  }
  return undefined;
}

/** Verify the ledger's tamper-evidence chain. */
export function verifyLedger(file: string): ChainVerification {
  return verifyChain(readLedger(file).records);
}

function needsLeadingNewline(file: string): boolean {
  let fd: number | undefined;
  try {
    fd = fs.openSync(file, "r");
    const size = fs.fstatSync(fd).size;
    if (size === 0) return false;
    const buf = Buffer.alloc(1);
    fs.readSync(fd, buf, 0, 1, size - 1);
    return buf[0] !== 0x0a; // last byte is not '\n'
  } catch {
    return false; // file doesn't exist yet
  } finally {
    if (fd !== undefined) fs.closeSync(fd);
  }
}

export interface LedgerReadResult {
  records: LedgerRecord[];
  /** Non-empty lines that failed to parse/validate (torn or corrupt). */
  skipped: number;
}

/** Validated, repair-tolerant read. Reports how many lines were quarantined. */
export function readLedger(file: string): LedgerReadResult {
  let raw: string;
  try {
    raw = fs.readFileSync(file, "utf8");
  } catch {
    return { records: [], skipped: 0 };
  }
  const records: LedgerRecord[] = [];
  let skipped = 0;
  for (const line of raw.split("\n")) {
    if (!line.trim()) continue;
    let parsed: unknown;
    try {
      parsed = JSON.parse(line);
    } catch {
      skipped++;
      continue;
    }
    const result = LedgerRecordSchema.safeParse(parsed);
    if (result.success) records.push(result.data);
    else skipped++;
  }
  return { records, skipped };
}

/** Convenience wrapper for the common case where callers only want the records. */
export function readRecords(file: string): LedgerRecord[] {
  return readLedger(file).records;
}

/**
 * Rewrite the ledger dropping any torn/corrupt lines. Returns how many were
 * removed. Used by `penny gc` / recovery — not on the hot path.
 */
export function repairLedger(file: string): number {
  const { records, skipped } = readLedger(file);
  if (skipped === 0) return 0;
  const body = records.map((r) => JSON.stringify(r)).join("\n") + (records.length ? "\n" : "");
  const tmp = `${file}.repair.${process.pid}.tmp`;
  fs.writeFileSync(tmp, body, "utf8");
  fs.renameSync(tmp, file);
  return skipped;
}

/** Total prior spend recorded for a session — makes --budget honest across resume. */
export function sessionSpend(records: LedgerRecord[], sessionId: string): number {
  return records
    .filter((r) => r.sessionId === sessionId)
    .reduce((sum, r) => sum + r.costUsd, 0);
}

export interface AggregateOptions {
  by: "project" | "model" | "day" | "session";
  sinceDays?: number;
  projectDir?: string;
}

export interface AggregateRow {
  key: string;
  costUsd: number;
  turns: number;
  inputTokens: number;
  outputTokens: number;
}

export function aggregate(records: LedgerRecord[], opts: AggregateOptions): AggregateRow[] {
  const cutoff =
    opts.sinceDays !== undefined ? Date.now() - opts.sinceDays * 24 * 60 * 60 * 1000 : undefined;

  const rows = new Map<string, AggregateRow>();
  for (const rec of records) {
    if (cutoff !== undefined && Date.parse(rec.ts) < cutoff) continue;
    if (opts.projectDir && rec.projectDir !== opts.projectDir) continue;
    const key =
      opts.by === "project"
        ? rec.projectDir
        : opts.by === "model"
          ? rec.model
          : opts.by === "session"
            ? rec.sessionId
            : rec.ts.slice(0, 10);
    let row = rows.get(key);
    if (!row) {
      row = { key, costUsd: 0, turns: 0, inputTokens: 0, outputTokens: 0 };
      rows.set(key, row);
    }
    row.costUsd += rec.costUsd;
    row.turns += 1;
    row.inputTokens += rec.usage.input;
    row.outputTokens += rec.usage.output;
  }
  return [...rows.values()].sort((a, b) => b.costUsd - a.costUsd);
}

/** Spend since local midnight — the "today" figure in the status bar. */
export function todaySpend(records: LedgerRecord[]): number {
  const midnight = new Date();
  midnight.setHours(0, 0, 0, 0);
  const cutoff = midnight.getTime();
  return records.filter((r) => Date.parse(r.ts) >= cutoff).reduce((sum, r) => sum + r.costUsd, 0);
}
