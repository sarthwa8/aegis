// `penny spend`, `penny estimate`, `penny models` — the CLI-side cost
// governance surface. Each returns a process exit code.

import { readRecords, aggregate, todaySpend } from "./cost/ledger.js";
import { LEDGER_FILE, PRICING_FILE } from "./config/paths.js";
import { formatUSD, knownModels, resolveRate } from "./cost/pricing.js";
import { approxTokens, ceilings, typicalFromLedger } from "./cost/estimate.js";
import { loadSessions } from "./session/store.js";
import { listHandoffs } from "./handoff.js";
import fs from "node:fs";
import path from "node:path";

const dim = (s: string) => (process.stdout.isTTY ? `\x1b[2m${s}\x1b[0m` : s);
const bold = (s: string) => (process.stdout.isTTY ? `\x1b[1m${s}\x1b[0m` : s);

export function runSpendReport(opts: { by: "project" | "model" | "day" | "session" | "branch"; days?: number; json?: boolean }): number {
  const records = readRecords(LEDGER_FILE);
  const rows = opts.by === "branch" ? byBranch(records, opts.days) : aggregate(records, { by: opts.by, sinceDays: opts.days });
  if (opts.by === "session") {
    const prompts = new Map(loadSessions().map((s) => [s.sessionId, s.firstPrompt]));
    for (const row of rows) {
      const p = prompts.get(row.key);
      if (p) row.key = `${oneLine(p, 40)} · ${row.key.slice(0, 8)}`;
    }
  }
  const total = rows.reduce((sum, r) => sum + r.costUsd, 0);

  if (opts.json) {
    console.log(JSON.stringify({ by: opts.by, days: opts.days ?? null, totalUsd: total, todayUsd: todaySpend(records), rows }, null, 2));
    return 0;
  }
  if (records.length === 0) {
    console.log("No spend recorded yet. Every Penny turn is logged to ~/.penny/ledger.jsonl as it completes.");
    return 0;
  }
  if (rows.length === 0) {
    console.log(`No spend in the last ${opts.days} day${opts.days === 1 ? "" : "s"}.`);
    return 0;
  }

  const label = { project: "Project", model: "Model", day: "Day", session: "Session", branch: "Branch" }[opts.by];
  const keyWidth = Math.min(60, Math.max(label.length, ...rows.map((r) => r.key.length)));
  const fit = (s: string) => (s.length > keyWidth ? "…" + s.slice(s.length - keyWidth + 1) : s);

  console.log("");
  console.log(bold(`${label.padEnd(keyWidth)}   ${"Cost".padStart(10)}   ${"Turns".padStart(6)}   ${"In/Out tokens".padStart(15)}`));
  for (const r of rows) {
    const toks = `${fmtK(r.inputTokens)}/${fmtK(r.outputTokens)}`;
    console.log(`${fit(r.key).padEnd(keyWidth)}   ${formatUSD(r.costUsd).padStart(10)}   ${String(r.turns).padStart(6)}   ${toks.padStart(15)}`);
  }
  console.log(dim("-".repeat(keyWidth + 41)));
  console.log(`${"Total".padEnd(keyWidth)}   ${formatUSD(total).padStart(10)}`);
  console.log(dim(`\nToday: ${formatUSD(todaySpend(records))}${opts.days ? ` · window: last ${opts.days}d` : ""}`));
  return 0;
}

export function runEstimate(opts: { prompt: string; model: string; cwd: string; maxTurns: number; json?: boolean }): number {
  const promptTokens = approxTokens(opts.prompt);
  const c = ceilings({ model: opts.model, maxTurns: opts.maxTurns, promptTokens });
  if (!c) {
    console.error(
      `No price known for "${opts.model}". Run \`penny models\` for priced models, ` +
        `or add a rate for it in ${PRICING_FILE}.`,
    );
    return 1;
  }
  const typical = typicalFromLedger(readRecords(LEDGER_FILE), opts.cwd, opts.model);

  if (opts.json) {
    console.log(JSON.stringify({ model: opts.model, maxTurns: opts.maxTurns, promptTokens, ...c, typical: typical ?? null }, null, 2));
    return 0;
  }

  const n = `${opts.maxTurns} turn${opts.maxTurns === 1 ? "" : "s"}`;
  console.log("");
  console.log(`${bold("penny estimate")}  ${dim("·")}  ${opts.model}`);
  console.log("");
  console.log(`  Worst case     ≤ ${formatUSD(c.noCacheUsd).padEnd(9)} ${dim(`${n} at full output, nothing cached`)}`);
  console.log(`  With caching   ≤ ${formatUSD(c.cachedUsd).padEnd(9)} ${dim(`same ${n}, history re-read from the prompt cache`)}`);
  if (typical) {
    const s = `${typical.sessions} session${typical.sessions === 1 ? "" : "s"}`;
    console.log(
      `  Typical here   ~ ${formatUSD(typical.medianSessionUsd).padEnd(9)} ${dim(
        `median of ${s} in this project · p90 ${formatUSD(typical.p90SessionUsd)} · ~${typical.medianTurns} turns`,
      )}`,
    );
  } else {
    console.log(`  Typical here     ${dim("no history for this project and model yet")}`);
  }
  console.log(dim(`\n  No API call was made. Cap it with: penny agent --budget ${suggestBudget(c.cachedUsd, typical?.p90SessionUsd)}`));
  return 0;
}

export function runModels(opts: { json?: boolean }): number {
  const rows = knownModels()
    .map((id) => ({ id, rate: resolveRate(id)! }))
    .sort((a, b) => b.rate.in - a.rate.in || a.id.localeCompare(b.id));
  if (opts.json) {
    console.log(JSON.stringify(rows.map((r) => ({ model: r.id, ...r.rate })), null, 2));
    return 0;
  }
  const w = Math.max(...rows.map((r) => r.id.length));
  console.log("");
  console.log(bold(`${"Model".padEnd(w)}   ${"Input".padStart(7)}   ${"Output".padStart(7)}   ${"Cache read".padStart(10)}`));
  for (const r of rows) {
    console.log(
      `${r.id.padEnd(w)}   ${money(r.rate.in).padStart(7)}   ${money(r.rate.out).padStart(7)}   ${money(r.rate.cacheRead).padStart(10)}`,
    );
  }
  console.log(dim(`\nUSD per million tokens. Override or add models in ${PRICING_FILE}.`));
  return 0;
}

/** A round budget a little above the likely cost — a starting point, not advice. */
export function suggestBudget(cachedCeilingUsd: number, p90Usd?: number): string {
  const basis = Math.max(p90Usd ?? 0, cachedCeilingUsd * 0.5);
  const steps = [0.25, 0.5, 1, 2, 3, 5, 10, 20, 50];
  const pick = steps.find((s) => s >= basis) ?? Math.ceil(basis);
  return Number.isInteger(pick) ? String(pick) : pick.toFixed(2);
}

function byBranch(records: ReturnType<typeof readRecords>, days?: number) {
  const sessions = new Map(loadSessions().map((s) => [s.sessionId, s]));
  const rows = new Map<string, { key: string; costUsd: number; turns: number; inputTokens: number; outputTokens: number }>();
  for (const r of aggregate(records, { by: "session", sinceDays: days })) {
    const s = sessions.get(r.key);
    const key = s?.branch ? `${path.basename(s.cwd)} · ${s.branch}` : s ? `${path.basename(s.cwd)} · (no branch)` : "(unknown session)";
    const row = rows.get(key) ?? { key, costUsd: 0, turns: 0, inputTokens: 0, outputTokens: 0 };
    row.costUsd += r.costUsd;
    row.turns += r.turns;
    row.inputTokens += r.inputTokens;
    row.outputTokens += r.outputTokens;
    rows.set(key, row);
  }
  return [...rows.values()].sort((a, b) => b.costUsd - a.costUsd);
}

export function runSessions(opts: { cwd: string; all?: boolean; limit: number; json?: boolean }): number {
  const records = readRecords(LEDGER_FILE);
  const spend = new Map<string, { cost: number; turns: number }>();
  for (const r of records) {
    const s = spend.get(r.sessionId) ?? { cost: 0, turns: 0 };
    s.cost += r.costUsd;
    s.turns += 1;
    spend.set(r.sessionId, s);
  }
  const rows = loadSessions()
    .filter((s) => opts.all || s.cwd === opts.cwd)
    .sort((a, b) => Date.parse(b.lastActive) - Date.parse(a.lastActive))
    .slice(0, opts.limit)
    .map((s) => ({ ...s, costUsd: spend.get(s.sessionId)?.cost ?? 0, turns: spend.get(s.sessionId)?.turns ?? 0 }));

  if (opts.json) {
    console.log(JSON.stringify(rows, null, 2));
    return 0;
  }
  if (rows.length === 0) {
    console.log(opts.all ? "No sessions yet." : "No sessions in this directory yet. `penny sessions --all` lists every project.");
    return 0;
  }
  console.log("");
  console.log(bold(`${"When".padEnd(16)}   ${"Cost".padStart(9)}   ${"Turns".padStart(5)}   Task`));
  for (const s of rows) {
    const when = new Date(s.lastActive).toISOString().replace("T", " ").slice(0, 16);
    const where = opts.all ? dim(`  ${path.basename(s.cwd)}`) : "";
    const flag = s.interrupted ? dim("  (ended mid-task)") : "";
    console.log(`${when}   ${formatUSD(s.costUsd).padStart(9)}   ${String(s.turns).padStart(5)}   ${oneLine(s.firstPrompt, 60)}${where}${flag}`);
  }
  console.log(dim(`\nResume one with full context: penny agent --resume <id>   ·   ids: penny sessions --json`));
  return 0;
}

export function runHandoffs(opts: { cwd: string; show?: boolean }): number {
  const all = listHandoffs(opts.cwd);
  if (opts.show) {
    const latest = all[0];
    if (!latest) {
      console.error("No handoffs in this project yet. Inside a session, /handoff writes one.");
      return 1;
    }
    process.stdout.write(fs.readFileSync(latest.file, "utf8").replace(/^<!-- penny:handoff[^\n]*-->\n/, ""));
    return 0;
  }
  if (all.length === 0) {
    console.log("No handoffs in this project yet. Inside a session, /handoff writes one; a budget stop writes one automatically.");
    return 0;
  }
  console.log("");
  for (const h of all.slice(0, 20)) {
    const when = new Date(h.mtimeMs).toISOString().replace("T", " ").slice(0, 16);
    console.log(`${h.open ? "● open     " : dim("○ picked up")}  ${when}  ${oneLine(h.title, 60)}  ${dim(path.relative(opts.cwd, h.file))}`);
  }
  console.log(dim("\nContinue the newest open one: penny pickup   ·   print it: penny handoffs --show"));
  return 0;
}

function oneLine(s: string, max: number): string {
  const flat = s.replace(/\s+/g, " ").trim();
  return flat.length > max ? flat.slice(0, max - 1) + "…" : flat;
}

function money(n: number): string {
  return `$${n < 1 ? n.toFixed(2) : n % 1 === 0 ? n.toFixed(0) : n.toFixed(2)}`;
}

function fmtK(n: number): string {
  if (n >= 1_000_000) return `${(n / 1e6).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1e3).toFixed(1)}k`;
  return String(n);
}
