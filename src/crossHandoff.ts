// Handoffs between agents. `penny handoff` writes a note from your latest
// session in this project — whichever agent ran it — and `penny pickup --to
// <agent>` starts the next agent from that note. Hit your Claude Code limit?
// Carry on in Codex without re-explaining the task.

import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { AGENT_LABEL, loadSessions, sessionsIn, totalTokens, type AgentId, type AgentSessionInfo } from "./agents/index.js";
import { latestOpenHandoff, markPickedUp, pickupPrompt, writeHandoff, type HandoffReason } from "./handoff.js";
import { gitSnapshot } from "./git.js";
import { compactTokens } from "./usage.js";

export function handoffFromSession(dir: string, s: AgentSessionInfo, reason: HandoffReason, note?: string): string {
  const changed = [...new Set(s.edits.map((e) => (path.isAbsolute(e.file) ? path.relative(dir, e.file) || e.file : e.file)))];
  return writeHandoff(dir, {
    reason,
    task: s.firstPrompt,
    sessionId: s.id,
    model: s.model || AGENT_LABEL[s.agent],
    turns: s.prompts,
    costUsd: s.costUsd ?? 0,
    spentText: s.costUsd === undefined ? `${compactTokens(totalTokens(s.tokens))} tokens` : undefined,
    agent: AGENT_LABEL[s.agent],
    activity: {
      filesChanged: changed,
      filesRead: [],
      commands: s.commands.slice(-15),
      toolCounts: {},
      lastAgentText: s.lastAgentText,
      contextTokens: 0,
    },
    endedAt: new Date(s.lastAt || Date.now()),
    note,
    git: gitSnapshot(dir),
  });
}

/** "today", "yesterday", "12 days ago" — how long ago `iso` was, by calendar day. */
export function describeAge(iso: string, now: Date = new Date()): { days: number; text: string } {
  const then = new Date(iso);
  const midnight = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.max(0, Math.round((midnight(now) - midnight(then)) / 86_400_000));
  return { days, text: days === 0 ? "today" : days === 1 ? "yesterday" : `${days} days ago` };
}

/** A session older than this gets a warning: it's probably not the work you meant. */
export const STALE_DAYS = 3;

export function runHandoff(opts: { from?: AgentId; note?: string }): number {
  const dir = process.cwd();
  const sessions = sessionsIn(loadSessions({ sinceMs: Date.now() - 14 * 86_400_000, agents: opts.from ? [opts.from] : undefined }), dir).filter(
    (s) => s.prompts > 0,
  );
  const s = sessions[0];
  if (!s) {
    console.error(`No recent ${opts.from ? AGENT_LABEL[opts.from] : "Claude Code or Codex"} session found for this folder.`);
    return 1;
  }
  const file = handoffFromSession(dir, s, "manual", opts.note);
  const age = describeAge(s.lastAt);
  const when = new Date(s.lastAt).toLocaleDateString(undefined, { month: "short", day: "numeric" });
  console.log(`Handoff written from your ${AGENT_LABEL[s.agent]} session "${s.firstPrompt.replace(/\s+/g, " ").slice(0, 60)}"`);
  console.log(`  last active ${when} (${age.text})`);
  console.log(`  ${path.relative(dir, file)}`);
  if (age.days > STALE_DAYS) {
    console.log(
      `\nNote: that session is ${age.text.replace(" ago", "")} old, the newest Penny found for this folder. If you meant more recent work, run penny handoff from the folder that session ran in.`,
    );
  }
  console.log("\nContinue it in any agent:  penny pickup --to claude  ·  --to codex  ·  --to gemini  ·  --print");
  return 0;
}

/** How to start each agent with an opening prompt (from each CLI's documented usage). */
export const LAUNCH: Record<string, { label: string; cmd: string; args: (prompt: string) => string[] }> = {
  claude: { label: "Claude Code", cmd: "claude", args: (p) => [p] },
  codex: { label: "Codex", cmd: "codex", args: (p) => [p] },
  gemini: { label: "Gemini CLI", cmd: "gemini", args: (p) => ["-i", p] },
};

export function runPickup(opts: { to?: string; print?: boolean }): number {
  const dir = process.cwd();
  const h = latestOpenHandoff(dir);
  if (!h) {
    console.error("No open handoff in this project. Write one with: penny handoff");
    return 1;
  }
  const prompt = pickupPrompt(fs.readFileSync(h.file, "utf8"));
  if (opts.print || !opts.to) {
    process.stdout.write(prompt + "\n");
    if (!opts.print) console.error(`\n(Paste that into any agent, or launch one: penny pickup --to ${Object.keys(LAUNCH).join("|")})`);
    return 0;
  }
  const target = LAUNCH[opts.to];
  if (!target) {
    console.error(`Unknown agent "${opts.to}". Supported: ${Object.keys(LAUNCH).join(", ")}. For anything else, use --print and paste.`);
    return 1;
  }
  console.error(`Picking up "${h.title}" in ${target.label}…`);
  const r = spawnSync(target.cmd, target.args(prompt), { stdio: "inherit", cwd: dir });
  if (r.error) {
    console.error(`Couldn't start ${target.cmd}: ${r.error.message}. Is ${target.label} installed?`);
    return 1;
  }
  markPickedUp(h.file);
  return r.status ?? 0;
}
