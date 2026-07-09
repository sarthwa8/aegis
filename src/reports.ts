// `aegis spend` and `aegis estimate` — the CLI-side cost governance surface.

import { readRecords, aggregate, todaySpend } from "./cost/ledger.js";
import { LEDGER_FILE } from "./config/paths.js";
import { formatUSD } from "./cost/pricing.js";
import { worstCaseCeilingUSD, typicalFromLedger } from "./cost/estimate.js";

export function runSpendReport(opts: { by: "project" | "model" | "day"; days?: number }): void {
  const records = readRecords(LEDGER_FILE);
  if (records.length === 0) {
    console.log("No spend recorded yet. Run some sessions first.");
    return;
  }
  const rows = aggregate(records, { by: opts.by, sinceDays: opts.days });
  const label = opts.by === "project" ? "Project" : opts.by === "model" ? "Model" : "Day";
  const keyWidth = Math.max(label.length, ...rows.map((r) => r.key.length));

  console.log("");
  console.log(`${label.padEnd(keyWidth)}   ${"Cost".padStart(10)}   ${"Turns".padStart(6)}   ${"In/Out tokens".padStart(18)}`);
  console.log("-".repeat(keyWidth + 42));
  let total = 0;
  for (const r of rows) {
    total += r.costUsd;
    const toks = `${fmtK(r.inputTokens)}/${fmtK(r.outputTokens)}`;
    console.log(`${r.key.padEnd(keyWidth)}   ${formatUSD(r.costUsd).padStart(10)}   ${String(r.turns).padStart(6)}   ${toks.padStart(18)}`);
  }
  console.log("-".repeat(keyWidth + 42));
  console.log(`${"TOTAL".padEnd(keyWidth)}   ${formatUSD(total).padStart(10)}`);
  console.log(`\nToday: ${formatUSD(todaySpend(records))}`);
}

export function runEstimate(opts: {
  prompt: string;
  model: string;
  cwd: string;
  maxTurns: number;
}): void {
  const ceiling = worstCaseCeilingUSD({ model: opts.model, maxTurns: opts.maxTurns });
  const records = readRecords(LEDGER_FILE);
  const typical = typicalFromLedger(records, opts.cwd, opts.model);

  console.log("");
  console.log(`Model:    ${opts.model}`);
  console.log(`Ceiling:  ≤ ${formatUSD(ceiling)}  (worst case: ${opts.maxTurns} turns at full output)`);
  if (typical) {
    console.log(`Typical:  ~ ${formatUSD(typical.medianSessionUsd)}  (median of ${typical.sessions} prior session${typical.sessions === 1 ? "" : "s"} here)`);
  } else {
    console.log(`Typical:  no history for this project yet`);
  }
  console.log(`\nNo API calls were made.`);
}

function fmtK(n: number): string {
  if (n >= 1_000_000) return `${(n / 1e6).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1e3).toFixed(1)}k`;
  return String(n);
}
