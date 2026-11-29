// `penny` with no arguments: a one-screen overview of your coding agents and
// this project — the place to start.

import fs from "node:fs";
import path from "node:path";
import { AGENT_LABEL, loadSessions, sessionsIn } from "./agents/index.js";
import { summarizeUsage, describeWindow, compactTokens } from "./usage.js";
import { latestOpenHandoff } from "./handoff.js";
import { readMemory } from "./memory.js";
import { syncMemory } from "./memorySync.js";
import { formatUSD } from "./cost/pricing.js";
import { claudeDir } from "./agents/claude.js";
import { pennyInstalled } from "./claudecode/settings.js";
import { ccBudget } from "./claudecode/commands.js";
import { PENNY_VERSION } from "./version.js";

export function runOverview(): number {
  const dir = process.cwd();
  const tty = process.stdout.isTTY;
  const dim = (s: string) => (tty ? `\x1b[2m${s}\x1b[0m` : s);
  const bold = (s: string) => (tty ? `\x1b[1m${s}\x1b[0m` : s);
  const sessions = loadSessions({ sinceMs: Date.now() - 7 * 86_400_000 });

  console.log("");
  console.log(`${bold("Penny")} ${dim(`v${PENNY_VERSION} · the companion for your coding agents`)}`);
  console.log("");
  console.log(bold("This week"));
  const rows = summarizeUsage(sessions);
  if (rows.length === 0) console.log(dim("  No Claude Code or Codex sessions found on this machine in the last 7 days."));
  for (const u of rows) {
    const money = u.costUsd !== undefined ? ` · ${formatUSD(u.costUsd)} at API prices` : "";
    const limit = u.limits?.primary ? ` · ${describeWindow(u.limits.primary)}` : "";
    console.log(`  ${AGENT_LABEL[u.agent].padEnd(12)} ${u.sessions} session${u.sessions === 1 ? "" : "s"} · ${compactTokens(u.tokens)} tokens${money}${limit}`);
  }

  console.log("");
  console.log(bold(`This project (${path.basename(dir)})`));
  const here = sessionsIn(sessions, dir);
  console.log(`  ${here.length ? `${here.length} agent session${here.length === 1 ? "" : "s"} here this week` : dim("no agent sessions here this week")}`);
  const h = latestOpenHandoff(dir);
  console.log(`  ${h ? `open handoff: "${h.title}" · penny pickup --to codex|claude` : dim("no open handoff")}`);
  const notes = readMemory(dir);
  if (notes.length) {
    const stale = syncMemory(dir, { check: true }).filter((r) => r.status === "out-of-date").length;
    console.log(`  ${notes.length} memory note${notes.length === 1 ? "" : "s"}${stale ? ` · ${stale} agent file(s) out of date, run penny memory sync` : " · synced to every agent"}`);
  } else {
    console.log(dim('  no shared memory yet · penny memory add "…"'));
  }

  let cc = { statusLine: false, guard: false };
  try {
    cc = pennyInstalled(JSON.parse(fs.readFileSync(path.join(claudeDir(), "settings.json"), "utf8")));
  } catch {
    // no settings yet
  }
  const budget = ccBudget();
  if (budget) {
    console.log("");
    console.log(`${bold("Claude Code budget")}  ${formatUSD(budget)} per session · tools are stopped at the cap · penny cc budget off`);
  }
  console.log("");
  console.log(bold("Next steps"));
  if (!cc.statusLine) console.log("  penny cc install --budget 2     status line, budget cap and auto-handoffs for Claude Code");
  console.log("  penny blame <file>              which AI session wrote which lines");
  console.log("  penny usage                     usage and limits for each agent");
  console.log(dim("\n  All commands: penny --help"));
  console.log("");
  return 0;
}
