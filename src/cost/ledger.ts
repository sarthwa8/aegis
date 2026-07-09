// Append-only spend ledger: one JSONL record per completed turn.
// Crash loses at most the in-flight turn. Reports stream-parse and aggregate;
// no database until the file measurably hurts.

import fs from "node:fs";
import path from "node:path";

export interface LedgerRecord {
  ts: string; // ISO 8601
  projectDir: string;
  sessionId: string;
  model: string;
  usage: {
    input: number;
    output: number;
    cacheRead: number;
    cacheWrite: number;
  };
  costUsd: number;
}

export function appendRecord(file: string, rec: LedgerRecord): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.appendFileSync(file, JSON.stringify(rec) + "\n", "utf8");
}

/** Tolerant parse: skips corrupt lines rather than failing the report. */
export function readRecords(file: string): LedgerRecord[] {
  let raw: string;
  try {
    raw = fs.readFileSync(file, "utf8");
  } catch {
    return [];
  }
  const records: LedgerRecord[] = [];
  for (const line of raw.split("\n")) {
    if (!line.trim()) continue;
    try {
      const rec = JSON.parse(line) as LedgerRecord;
      if (typeof rec.costUsd === "number" && typeof rec.ts === "string") {
        records.push(rec);
      }
    } catch {
      // skip corrupt line
    }
  }
  return records;
}

/** Total prior spend recorded for a session — makes --budget honest across resume. */
export function sessionSpend(records: LedgerRecord[], sessionId: string): number {
  return records
    .filter((r) => r.sessionId === sessionId)
    .reduce((sum, r) => sum + r.costUsd, 0);
}

export interface AggregateOptions {
  by: "project" | "model" | "day";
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

export function aggregate(
  records: LedgerRecord[],
  opts: AggregateOptions,
): AggregateRow[] {
  const cutoff =
    opts.sinceDays !== undefined
      ? Date.now() - opts.sinceDays * 24 * 60 * 60 * 1000
      : undefined;

  const rows = new Map<string, AggregateRow>();
  for (const rec of records) {
    if (cutoff !== undefined && Date.parse(rec.ts) < cutoff) continue;
    if (opts.projectDir && rec.projectDir !== opts.projectDir) continue;
    const key =
      opts.by === "project"
        ? rec.projectDir
        : opts.by === "model"
          ? rec.model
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
  return records
    .filter((r) => Date.parse(r.ts) >= cutoff)
    .reduce((sum, r) => sum + r.costUsd, 0);
}
