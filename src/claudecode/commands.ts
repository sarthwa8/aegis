// `penny cc …` — Penny for people who use Claude Code.
//
//   penny cc install [--budget 2]   status line + budget guard in ~/.claude/settings.json
//   penny cc budget [usd|off]       per-session budget the guard enforces
//   penny cc spend [--days 30]      what your Claude Code sessions cost at API prices
//   penny cc statusline             (called by Claude Code) one-line cost + budget
//   penny cc guard                  (called by Claude Code) PreToolUse budget hook
//   penny cc uninstall | status
//
// The two commands Claude Code calls must never break it: any failure exits 0
// with no output, which Claude Code treats as "no opinion".

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { PENNY_DIR, ensurePennyDir } from "../config/paths.js";
import { loadRawConfig, saveConfig } from "../config/settings.js";
import { readValidated, writeAtomic } from "../config/io.js";
import { formatUSD } from "../cost/pricing.js";
import { parseUsd } from "../args.js";
import { localDay, mergeSummaries, summarizeTranscript, type TranscriptSummary } from "./transcript.js";
import { guardDecision, hookOutput, renderStatusLine } from "./guard.js";
import { pennyInstalled, installPenny, uninstallPenny } from "./settings.js";
import { z } from "zod";

const GUARD_STATE = path.join(PENNY_DIR, "cc-guard.json");
const GuardStateSchema = z.object({ warned: z.record(z.string(), z.number()) });

export function claudeDir(): string {
  return process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), ".claude");
}

/** The budget the guard enforces: PENNY_CC_BUDGET overrides the saved setting. */
export function ccBudget(): number | undefined {
  const env = process.env.PENNY_CC_BUDGET;
  if (env) {
    try {
      return parseUsd(env);
    } catch {
      return undefined;
    }
  }
  return loadRawConfig()?.claudeCodeBudgetUsd;
}

async function readStdin(timeoutMs = 2000): Promise<string> {
  if (process.stdin.isTTY) return "";
  return new Promise((resolve) => {
    let data = "";
    const timer = setTimeout(() => resolve(data), timeoutMs);
    process.stdin.setEncoding("utf8");
    process.stdin.on("data", (c) => (data += c));
    process.stdin.on("end", () => {
      clearTimeout(timer);
      resolve(data);
    });
    process.stdin.on("error", () => resolve(data));
  });
}

function summarizeFile(file: string, seen?: Set<string>, sinceMs?: number): TranscriptSummary | undefined {
  try {
    return summarizeTranscript(fs.readFileSync(file, "utf8"), { seen, sinceMs });
  } catch {
    return undefined;
  }
}

/** A session's main transcript plus the subagent transcripts Claude Code keeps beside it. */
function subagentFiles(transcriptPath: string): string[] {
  const dir = transcriptPath.replace(/\.jsonl$/, "");
  const out: string[] = [];
  const walk = (d: string, depth: number) => {
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(d, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      const p = path.join(d, e.name);
      if (e.isDirectory() && depth < 3) walk(p, depth + 1);
      else if (e.isFile() && e.name.endsWith(".jsonl")) out.push(p);
    }
  };
  walk(path.join(dir, "subagents"), 0);
  return out;
}

function summarizeSession(transcriptPath: string): TranscriptSummary | undefined {
  const seen = new Set<string>();
  const main = summarizeFile(transcriptPath, seen);
  if (!main) return undefined;
  const subs = subagentFiles(transcriptPath)
    .map((f) => summarizeFile(f, seen))
    .filter((s): s is TranscriptSummary => Boolean(s));
  const merged = mergeSummaries([main, ...subs]);
  merged.contextTokens = main.contextTokens; // context is the main conversation's
  return merged;
}

// ---------------------------------------------------------------- hooks

export async function runCcStatusline(): Promise<number> {
  try {
    const input = JSON.parse((await readStdin()) || "{}") as { transcript_path?: string };
    const summary = input.transcript_path ? summarizeSession(input.transcript_path) : undefined;
    const line = renderStatusLine(summary ?? { costUsd: 0, contextTokens: 0, unpricedModels: [] }, ccBudget());
    process.stdout.write(line + "\n");
  } catch {
    process.stdout.write("◆ penny\n");
  }
  return 0;
}

export async function runCcGuard(): Promise<number> {
  try {
    const budget = ccBudget();
    if (!budget) return 0;
    const input = JSON.parse((await readStdin()) || "{}") as { transcript_path?: string; session_id?: string };
    if (!input.transcript_path) return 0;
    const summary = summarizeSession(input.transcript_path);
    if (!summary) return 0;

    const sessionId = input.session_id || summary.sessionId || input.transcript_path;
    const state = loadGuardState();
    const decision = guardDecision(summary.costUsd, budget, sessionId in state.warned);
    if (decision.kind === "warn") {
      state.warned[sessionId] = Date.now();
      saveGuardState(state);
    }
    const out = hookOutput(decision);
    if (out) process.stdout.write(JSON.stringify(out) + "\n");
  } catch {
    // fail open: never block Claude Code because of a Penny error
  }
  return 0;
}

/** SessionEnd hook: leave a handoff when a session that changed files closes. */
export async function runCcHandoff(): Promise<number> {
  try {
    const input = JSON.parse((await readStdin()) || "{}") as { transcript_path?: string; cwd?: string; reason?: string };
    if (!input.transcript_path || input.reason === "clear") return 0;
    const { parseClaudeSession } = await import("../agents/claude.js");
    const { handoffFromSession } = await import("../crossHandoff.js");
    const s = parseClaudeSession(fs.readFileSync(input.transcript_path, "utf8"), input.transcript_path);
    const dir = input.cwd || s.cwd;
    if (!dir || s.edits.length === 0) return 0;
    handoffFromSession(dir, s, "exit");
  } catch {
    // fail open
  }
  return 0;
}

function loadGuardState(): z.infer<typeof GuardStateSchema> {
  try {
    const s = readValidated(GUARD_STATE, GuardStateSchema) ?? { warned: {} };
    const weekAgo = Date.now() - 7 * 24 * 3600 * 1000;
    for (const [k, v] of Object.entries(s.warned)) if (v < weekAgo) delete s.warned[k];
    return s;
  } catch {
    return { warned: {} };
  }
}

function saveGuardState(s: z.infer<typeof GuardStateSchema>): void {
  try {
    ensurePennyDir();
    writeAtomic(GUARD_STATE, JSON.stringify(s));
  } catch {
    // best effort
  }
}

// ---------------------------------------------------------------- setup

function settingsPath(project: boolean): string {
  return project ? path.join(process.cwd(), ".claude", "settings.local.json") : path.join(claudeDir(), "settings.json");
}

function readSettings(file: string): Record<string, unknown> | undefined {
  if (!fs.existsSync(file)) return {};
  try {
    const parsed = JSON.parse(fs.readFileSync(file, "utf8"));
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : undefined;
  } catch {
    return undefined;
  }
}

/** How Claude Code should invoke Penny: `penny` if it's on PATH, else this exact install. */
export function pennyCommand(): { command: string; ephemeral: boolean } {
  const script = fs.realpathSync(process.argv[1] ?? "");
  const ephemeral = script.includes(`${path.sep}_npx${path.sep}`);
  const which = spawnSync(process.platform === "win32" ? "where" : "command", process.platform === "win32" ? ["penny"] : ["-v", "penny"], {
    shell: process.platform !== "win32",
    encoding: "utf8",
  });
  if (which.status === 0 && which.stdout.trim()) return { command: "penny", ephemeral: false };
  // `node` from PATH survives Node upgrades; process.execPath is version-pinned.
  return { command: `node "${script}"`, ephemeral };
}

export function runCcInstall(opts: { budget?: number; force?: boolean; project?: boolean }): number {
  const file = settingsPath(Boolean(opts.project));
  const existing = readSettings(file);
  if (!existing) {
    console.error(`${file} isn't valid JSON, so Penny won't touch it. Fix it and run this again.`);
    return 1;
  }
  const { command, ephemeral } = pennyCommand();
  if (ephemeral) {
    console.error("Run this from a global install so Claude Code has a stable path to call:\n  npm i -g penny-code && penny cc install");
    return 1;
  }
  const result = installPenny(existing, command, { force: opts.force });
  fs.mkdirSync(path.dirname(file), { recursive: true });
  if (fs.existsSync(file)) fs.copyFileSync(file, `${file}.penny-backup`);
  writeAtomic(file, JSON.stringify(result.settings, null, 2) + "\n");

  if (opts.budget) saveConfig({ ...(loadRawConfig() ?? {}), claudeCodeBudgetUsd: opts.budget });
  const budget = ccBudget();

  console.log("");
  console.log(`  Penny is set up in Claude Code (${file})`);
  console.log("");
  console.log(
    result.statusLine === "kept-existing"
      ? "  · status line: you already have one, so it was left alone (--force replaces it)"
      : "  · status line: session cost, context size and budget in Claude Code's footer",
  );
  console.log("  · handoffs: when a session that changed files ends, a note lands in .penny/handoffs/ (penny pickup continues it in any agent)");
  console.log(
    budget
      ? `  · budget guard: ${formatUSD(budget)} per session; tools are denied with a wrap-up instruction at the cap`
      : "  · budget guard: installed but idle until you set a budget:  penny cc budget 2",
  );
  console.log("");
  console.log("  Restart Claude Code to pick it up. Undo any time: penny cc uninstall");
  if (fs.existsSync(`${file}.penny-backup`)) console.log(`  Your previous settings are saved at ${file}.penny-backup`);
  console.log("");
  return 0;
}

export function runCcUninstall(opts: { project?: boolean }): number {
  const file = settingsPath(Boolean(opts.project));
  const existing = readSettings(file);
  if (!existing) {
    console.error(`${file} isn't valid JSON; nothing changed.`);
    return 1;
  }
  const { settings, removed } = uninstallPenny(existing);
  // The saved budget would otherwise linger and be enforced again by the
  // Claude Code plugin's guard, or by a later install, with no visible sign.
  const cfg = loadRawConfig();
  const hadBudget = !opts.project && cfg?.claudeCodeBudgetUsd !== undefined;
  if (hadBudget && cfg) {
    const { claudeCodeBudgetUsd: _drop, ...rest } = cfg;
    saveConfig(rest);
  }
  if (removed.length === 0) {
    console.log(hadBudget ? "Removed the saved Claude Code budget. Nothing else was installed." : "Penny isn't installed in Claude Code; nothing to remove.");
    return 0;
  }
  writeAtomic(file, JSON.stringify(settings, null, 2) + "\n");
  console.log(`Removed the ${removed.join(" and ")}${hadBudget ? " and the saved budget" : ""} from Claude Code. Restart Claude Code.`);
  return 0;
}

export function runCcBudget(value?: string): number {
  if (!value) {
    const b = ccBudget();
    console.log(b ? `Claude Code sessions are capped at ${formatUSD(b)} each.` : "No Claude Code budget set. Set one: penny cc budget 2");
    if (process.env.PENNY_CC_BUDGET) console.log("(from the PENNY_CC_BUDGET environment variable)");
    return 0;
  }
  const cfg = { ...(loadRawConfig() ?? {}) };
  if (value === "off" || value === "none") {
    delete cfg.claudeCodeBudgetUsd;
    saveConfig(cfg);
    console.log("Claude Code budget removed. The guard allows everything; the status line still shows cost.");
    return 0;
  }
  try {
    cfg.claudeCodeBudgetUsd = parseUsd(value);
  } catch (err) {
    console.error((err as Error).message);
    return 1;
  }
  saveConfig(cfg);
  console.log(`Claude Code sessions are now capped at ${formatUSD(cfg.claudeCodeBudgetUsd)} each. Running sessions pick this up on their next tool call.`);
  return 0;
}

export function runCcStatus(): number {
  const file = settingsPath(false);
  const s = readSettings(file) ?? {};
  const inst = pennyInstalled(s);
  const b = ccBudget();
  console.log("");
  console.log(`  status line   ${inst.statusLine ? "installed" : "not installed"}`);
  console.log(`  budget guard  ${inst.guard ? "installed" : "not installed"}${inst.guard ? (b ? ` · ${formatUSD(b)} per session` : " · idle (no budget set)") : ""}`);
  console.log(`  settings      ${file}`);
  if (!inst.statusLine || !inst.guard) console.log("\n  Set up: penny cc install --budget 2");
  console.log("");
  return 0;
}

// ---------------------------------------------------------------- spend

function transcriptFiles(sinceMs: number): string[] {
  const root = path.join(claudeDir(), "projects");
  const out: string[] = [];
  const walk = (dir: string, depth: number) => {
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      const p = path.join(dir, e.name);
      if (e.isDirectory() && depth < 4) walk(p, depth + 1);
      else if (e.isFile() && e.name.endsWith(".jsonl")) {
        try {
          if (fs.statSync(p).mtimeMs >= sinceMs) out.push(p);
        } catch {
          // vanished
        }
      }
    }
  };
  walk(root, 0);
  return out;
}

export interface CcSpendReport {
  days: number;
  sessions: number;
  totalUsd: number;
  byProject: { key: string; costUsd: number; sessions: number }[];
  byModel: { key: string; costUsd: number }[];
  byDay: { key: string; costUsd: number }[];
  topSessions: { sessionId: string; project: string; firstPrompt: string; costUsd: number; lastAt: string }[];
  unpricedModels: string[];
}

/** Summaries must already be windowed (summarizeTranscript's sinceMs). */
export function buildCcSpend(summaries: TranscriptSummary[], days: number): CcSpendReport {
  const proj = new Map<string, { costUsd: number; sessions: number }>();
  const model = new Map<string, number>();
  const day = new Map<string, number>();
  const unpriced = new Set<string>();
  let total = 0;
  const kept = summaries.filter((s) => s.costUsd > 0);
  for (const s of kept) {
    total += s.costUsd;
    const p = proj.get(s.cwd || "(unknown)") ?? { costUsd: 0, sessions: 0 };
    p.costUsd += s.costUsd;
    p.sessions += 1;
    proj.set(s.cwd || "(unknown)", p);
    for (const [m, v] of Object.entries(s.byModel)) model.set(m, (model.get(m) ?? 0) + v.costUsd);
    for (const [d, v] of Object.entries(s.byDay)) day.set(d, (day.get(d) ?? 0) + v);
    s.unpricedModels.forEach((m) => unpriced.add(m));
  }
  const sortDesc = <T extends { costUsd: number }>(a: T[]) => a.sort((x, y) => y.costUsd - x.costUsd);
  return {
    days,
    sessions: kept.length,
    totalUsd: total,
    byProject: sortDesc([...proj].map(([key, v]) => ({ key, ...v }))),
    byModel: sortDesc([...model].map(([key, costUsd]) => ({ key, costUsd }))),
    byDay: [...day].map(([key, costUsd]) => ({ key, costUsd })).sort((a, b) => a.key.localeCompare(b.key)),
    topSessions: sortDesc(
      kept.map((s) => ({ sessionId: s.sessionId, project: s.cwd, firstPrompt: s.firstPrompt, costUsd: s.costUsd, lastAt: s.lastAt })),
    ).slice(0, 5),
    unpricedModels: [...unpriced],
  };
}

export function runCcSpend(opts: { days: number; json?: boolean }): number {
  const sinceMs = Date.now() - opts.days * 24 * 3600 * 1000;
  const files = transcriptFiles(sinceMs);
  // Main transcripts first so subagent files attribute to their parent session.
  files.sort((a, b) => Number(a.includes(`${path.sep}subagents${path.sep}`)) - Number(b.includes(`${path.sep}subagents${path.sep}`)));
  const seen = new Set<string>();
  const bySession = new Map<string, TranscriptSummary[]>();
  for (const f of files) {
    const s = summarizeFile(f, seen, sinceMs);
    if (!s) continue;
    const key = s.sessionId || f;
    bySession.set(key, [...(bySession.get(key) ?? []), s]);
  }
  const summaries = [...bySession.values()].map(mergeSummaries);
  const r = buildCcSpend(summaries, opts.days);
  if (opts.json) {
    console.log(JSON.stringify(r, null, 2));
    return 0;
  }
  if (r.sessions === 0) {
    console.log(`No Claude Code sessions with usage in the last ${opts.days} days (looked in ${path.join(claudeDir(), "projects")}).`);
    return 0;
  }
  const tty = process.stdout.isTTY;
  const b = (s: string) => (tty ? `\x1b[1m${s}\x1b[0m` : s);
  const d = (s: string) => (tty ? `\x1b[2m${s}\x1b[0m` : s);
  const home = os.homedir();
  const short = (p: string) => (p.startsWith(home) ? "~" + p.slice(home.length) : p);
  const fit = (s: string, n: number) => (s.length > n ? "…" + s.slice(s.length - n + 1) : s);

  console.log("");
  console.log(b(`Claude Code, last ${opts.days} days: ${formatUSD(r.totalUsd)} across ${r.sessions} session${r.sessions === 1 ? "" : "s"}`));
  console.log(d("At API list prices. On a subscription plan this is what the same usage would cost on the API."));
  console.log("");
  console.log(b("By project"));
  for (const p of r.byProject.slice(0, 8)) console.log(`  ${formatUSD(p.costUsd).padStart(9)}  ${fit(short(p.key), 56).padEnd(56)} ${d(`${p.sessions} session${p.sessions === 1 ? "" : "s"}`)}`);
  console.log("");
  console.log(b("By model"));
  for (const m of r.byModel) console.log(`  ${formatUSD(m.costUsd).padStart(9)}  ${m.key}`);
  console.log("");
  console.log(b("Most expensive sessions"));
  for (const s of r.topSessions) {
    const prompt = s.firstPrompt.replace(/\s+/g, " ").slice(0, 60) || "(no prompt)";
    console.log(`  ${formatUSD(s.costUsd).padStart(9)}  ${prompt}  ${d(path.basename(s.project || ""))}`);
  }
  const spentByDay = new Map(r.byDay.map((x) => [x.key, x.costUsd]));
  const week = Array.from({ length: 7 }, (_, i) => localDay(new Date(Date.now() - (6 - i) * 24 * 3600 * 1000).toISOString()));
  const max = Math.max(0, ...week.map((k) => spentByDay.get(k) ?? 0));
  if (max > 0) {
    console.log("");
    console.log(b("Last 7 days"));
    for (const k of week) {
      const v = spentByDay.get(k) ?? 0;
      console.log(`  ${k}  ${v > 0 ? "▇".repeat(Math.max(1, Math.round((v / max) * 24))) : d("·")} ${v > 0 ? formatUSD(v) : ""}`);
    }
  }
  if (r.unpricedModels.length) console.log(d(`\nNo price for: ${r.unpricedModels.join(", ")} (counted as $0).`));
  console.log(d("\nCap future sessions: penny cc install --budget 2"));
  return 0;
}
