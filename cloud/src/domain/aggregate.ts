// Spend rollups over stored records. Pure; the handler feeds it whatever it
// queried from DynamoDB. Mirrors the CLI's local aggregation so a developer's
// own numbers reconcile with the org dashboard.

export interface StoredSpend {
  developer: string;
  projectDir: string;
  model: string;
  ts: string;
  costUsd: number;
  inputTokens: number;
  outputTokens: number;
}

export type Dimension = "developer" | "project" | "model" | "day";

export interface RollupRow {
  key: string;
  costUsd: number;
  turns: number;
  inputTokens: number;
  outputTokens: number;
}

export function rollup(records: StoredSpend[], dimension: Dimension): RollupRow[] {
  const rows = new Map<string, RollupRow>();
  for (const r of records) {
    const key =
      dimension === "developer"
        ? r.developer
        : dimension === "project"
          ? r.projectDir
          : dimension === "model"
            ? r.model
            : r.ts.slice(0, 10);
    let row = rows.get(key);
    if (!row) {
      row = { key, costUsd: 0, turns: 0, inputTokens: 0, outputTokens: 0 };
      rows.set(key, row);
    }
    row.costUsd += r.costUsd;
    row.turns += 1;
    row.inputTokens += r.inputTokens;
    row.outputTokens += r.outputTokens;
  }
  // Round to cents-ish precision to avoid float noise in reports.
  for (const row of rows.values()) row.costUsd = Math.round(row.costUsd * 1e6) / 1e6;
  return [...rows.values()].sort((a, b) => b.costUsd - a.costUsd);
}

export function totalSpend(records: StoredSpend[]): number {
  return Math.round(records.reduce((s, r) => s + r.costUsd, 0) * 1e6) / 1e6;
}

/** Spend for one developer since a cutoff (for daily-cap policy checks). */
export function developerSpendSince(records: StoredSpend[], developer: string, sinceMs: number): number {
  return records
    .filter((r) => r.developer === developer && Date.parse(r.ts) >= sinceMs)
    .reduce((s, r) => s + r.costUsd, 0);
}
