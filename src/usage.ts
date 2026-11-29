// `penny usage` — what every coding agent on this machine used, and for agents
// that report it (Codex), how close you are to your plan's limits.

import { AGENT_LABEL, loadSessions, totalTokens, type AgentId, type AgentSessionInfo, type LimitSnapshot, type LimitWindow } from "./agents/index.js";
import { formatUSD } from "./cost/pricing.js";

export interface AgentUsage {
  agent: AgentId;
  sessions: number;
  tokens: number;
  costUsd?: number;
  last5hTokens: number;
  last5hCostUsd?: number;
  limits?: LimitSnapshot;
  topSession?: { prompt: string; costUsd?: number; tokens: number };
}

export function summarizeUsage(sessions: AgentSessionInfo[], now = Date.now()): AgentUsage[] {
  const since5h = new Date(now - 5 * 3600_000).toISOString().slice(0, 13);
  const by = new Map<AgentId, AgentUsage>();
  for (const s of sessions) {
    const u = by.get(s.agent) ?? { agent: s.agent, sessions: 0, tokens: 0, last5hTokens: 0 };
    u.sessions += 1;
    u.tokens += totalTokens(s.tokens);
    if (s.costUsd !== undefined) u.costUsd = (u.costUsd ?? 0) + s.costUsd;
    for (const [hour, n] of Object.entries(s.tokensByHour)) if (hour >= since5h) u.last5hTokens += n;
    if (s.costUsd !== undefined) {
      for (const [hour, c] of Object.entries(s.costByHour)) if (hour >= since5h) u.last5hCostUsd = (u.last5hCostUsd ?? 0) + c;
    }
    if (s.limits && (!u.limits || s.limits.at > u.limits.at)) u.limits = s.limits;
    const weight = s.costUsd ?? totalTokens(s.tokens);
    const top = u.topSession ? (u.topSession.costUsd ?? u.topSession.tokens) : -1;
    if (weight > top) u.topSession = { prompt: s.firstPrompt, costUsd: s.costUsd, tokens: totalTokens(s.tokens) };
    by.set(s.agent, u);
  }
  return [...by.values()].sort((a, b) => b.tokens - a.tokens);
}

export function windowName(minutes?: number): string {
  if (!minutes) return "limit";
  if (minutes % 10080 === 0) return minutes === 10080 ? "weekly limit" : `${minutes / 10080}-week limit`;
  if (minutes % 1440 === 0) return minutes === 1440 ? "daily limit" : `${minutes / 1440}-day limit`;
  if (minutes % 60 === 0) return `${minutes / 60}-hour limit`;
  return `${minutes}-minute limit`;
}

export function untilReset(resetsAt: number | undefined, now = Date.now()): string {
  if (!resetsAt) return "";
  const ms = resetsAt * 1000 - now;
  if (ms <= 0) return "has reset";
  const h = Math.floor(ms / 3600_000);
  const m = Math.round((ms % 3600_000) / 60_000);
  if (h >= 48) return `resets in ${Math.round(h / 24)} days`;
  return h > 0 ? `resets in ${h}h ${m}m` : `resets in ${m}m`;
}

export function describeWindow(w: LimitWindow, now = Date.now()): string {
  const reset = untilReset(w.resetsAt, now);
  return `${windowName(w.windowMinutes)} ${Math.round(w.usedPercent)}% used${reset ? `, ${reset}` : ""}`;
}

export function compactTokens(n: number): string {
  return n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${Math.round(n / 1e3)}k` : String(n);
}

export function runUsage(opts: { days: number; json?: boolean }): number {
  const sessions = loadSessions({ sinceMs: Date.now() - opts.days * 86_400_000 });
  const rows = summarizeUsage(sessions);
  if (opts.json) {
    console.log(JSON.stringify({ days: opts.days, agents: rows }, null, 2));
    return 0;
  }
  const tty = process.stdout.isTTY;
  const dim = (s: string) => (tty ? `\x1b[2m${s}\x1b[0m` : s);
  const bold = (s: string) => (tty ? `\x1b[1m${s}\x1b[0m` : s);
  const warn = (s: string) => (tty ? `\x1b[33m${s}\x1b[0m` : s);
  console.log("");
  if (rows.length === 0) {
    console.log(`No Claude Code or Codex sessions in the last ${opts.days} days on this machine.`);
    return 0;
  }
  console.log(bold(`Your coding agents, last ${opts.days} days`));
  for (const u of rows) {
    console.log("");
    const money = u.costUsd !== undefined ? `  ${formatUSD(u.costUsd)} at API prices` : "";
    console.log(`  ${bold(AGENT_LABEL[u.agent])}   ${u.sessions} session${u.sessions === 1 ? "" : "s"} · ${compactTokens(u.tokens)} tokens${money}`);
    const recent = u.last5hTokens ? `${compactTokens(u.last5hTokens)} tokens${u.last5hCostUsd !== undefined ? ` (${formatUSD(u.last5hCostUsd)})` : ""}` : "nothing";
    console.log(dim(`    last 5 hours: ${recent}`));
    if (u.limits) {
      for (const w of [u.limits.primary, u.limits.secondary]) {
        if (!w) continue;
        const line = `    ${describeWindow(w)}`;
        console.log(w.usedPercent >= 80 ? warn(line) : line);
      }
      if (u.limits.plan) console.log(dim(`    plan: ${u.limits.plan} · as of ${new Date(u.limits.at).toLocaleString()}`));
    } else if (u.agent === "claude-code") {
      console.log(dim("    plan limits: Claude Code doesn't record them locally; /usage inside Claude Code shows them"));
    }
    if (u.topSession) console.log(dim(`    biggest session: "${u.topSession.prompt.replace(/\s+/g, " ").slice(0, 60)}"`));
  }
  console.log(dim("\nDetails per project and model: penny cc spend · penny spend"));
  return 0;
}
