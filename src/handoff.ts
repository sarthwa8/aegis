// Handoffs: a short, structured note written when a session stops — by budget,
// on /handoff, or on exit — so the work can be picked up by a teammate, by you
// tomorrow, or by a fresh session (/pickup). A fresh session seeded with a
// one-page note costs a fraction of `--resume`, which re-reads the whole
// transcript on every turn.
//
// Notes live in <project>/.penny/handoffs/*.md. The first line carries the
// note's status so /pickup can find the newest open one.

import fs from "node:fs";
import path from "node:path";
import { formatUSD } from "./cost/pricing.js";
import type { ActivitySnapshot } from "./session/activity.js";

export type HandoffReason = "budget" | "manual" | "exit";

export interface HandoffInput {
  reason: HandoffReason;
  task: string;
  sessionId?: string;
  model: string;
  turns: number;
  costUsd: number;
  budgetUsd?: number;
  activity: ActivitySnapshot;
  endedAt: Date;
  /** Optional extra notes from the user (/handoff <note>). */
  note?: string;
  git?: { branch?: string; diffStat?: string };
  /** Which agent ran the session (cross-agent handoffs). */
  agent?: string;
  /** Replaces the dollar figure when the agent's cost isn't known (e.g. "1.2M tokens"). */
  spentText?: string;
}

const OPEN = "<!-- penny:handoff status=open -->";
const DONE = "<!-- penny:handoff status=picked-up -->";
const MAX_LIST = 15;

export function handoffDir(cwd: string): string {
  return path.join(cwd, ".penny", "handoffs");
}

const REASON: Record<HandoffReason, string> = {
  budget: "the budget ran out",
  manual: "it was handed off on request",
  exit: "the session was closed",
};

export function buildHandoff(h: HandoffInput): string {
  const a = h.activity;
  const lines: string[] = [OPEN, `# Handoff: ${oneLine(h.task) || "untitled session"}`, ""];
  const budget = h.budgetUsd ? ` of a ${formatUSD(h.budgetUsd)} budget` : "";
  lines.push(
    `- **Stopped because** ${REASON[h.reason]} · ${h.endedAt.toISOString().replace("T", " ").slice(0, 16)} UTC`,
    `- **Spent** ${h.spentText ?? formatUSD(h.costUsd)}${budget} over ${h.turns} turn${h.turns === 1 ? "" : "s"} on ${h.model}`,
  );
  if (h.agent) lines.push(`- **Agent** ${h.agent}`);
  if (h.sessionId) lines.push(`- **Session** \`${h.sessionId}\``);
  if (h.git?.branch) lines.push(`- **Branch** \`${h.git.branch}\``);

  if (h.note?.trim()) lines.push("", "## Note from the developer", "", h.note.trim());

  lines.push("", "## Where the agent left off", "", a.lastAgentText ? quote(a.lastAgentText) : "_The agent had not reported anything yet._");

  lines.push("", "## Files changed", "", ...list(a.filesChanged, (f) => `- \`${f}\``, "_None._"));
  if (h.git?.diffStat) lines.push("", "## Uncommitted changes", "", "```", h.git.diffStat, "```");
  if (a.commands.length) lines.push("", "## Commands run", "", ...list(a.commands, (c) => `- \`${oneLine(c)}\``));
  if (a.filesRead.length) lines.push("", "## Also read", "", ...list(a.filesRead, (f) => `- \`${f}\``));

  lines.push(
    "",
    "## Pick it up",
    "",
    "- **Any agent:** `penny pickup --to claude` (or `codex`, `gemini`), or `penny pickup --print` and paste it. A fresh session starts from this note.",
  );
  if (h.sessionId) {
    lines.push(`- **Full context:** \`penny agent --resume ${h.sessionId}\`. Every turn re-reads the whole earlier transcript, so it costs more.`);
  }
  return lines.join("\n") + "\n";
}

/** The first message of a session that picks up a handoff. */
export function pickupPrompt(note: string): string {
  return [
    "You are picking up work from an earlier session. Its handoff note is below.",
    "Files may have changed since it was written, so check the current state before editing.",
    "Then continue with what remains. If nothing remains, say so and stop.",
    "",
    "<handoff>",
    note.replace(OPEN, "").replace(DONE, "").trim(),
    "</handoff>",
  ].join("\n");
}

export function writeHandoff(cwd: string, h: HandoffInput): string {
  const dir = handoffDir(cwd);
  fs.mkdirSync(dir, { recursive: true });
  const stamp = h.endedAt.toISOString().slice(0, 16).replace(/[:T]/g, "-");
  const short = (h.sessionId ?? "session").replace(/[^a-zA-Z0-9]/g, "").slice(0, 8);
  let file = path.join(dir, `${stamp}-${short}.md`);
  for (let n = 2; fs.existsSync(file); n++) file = path.join(dir, `${stamp}-${short}-${n}.md`);
  fs.writeFileSync(file, buildHandoff(h), "utf8");
  return file;
}

export interface HandoffFile {
  file: string;
  open: boolean;
  title: string;
  mtimeMs: number;
}

export function listHandoffs(cwd: string): HandoffFile[] {
  const dir = handoffDir(cwd);
  let names: string[];
  try {
    names = fs.readdirSync(dir).filter((n) => n.endsWith(".md"));
  } catch {
    return [];
  }
  return names
    .map((n) => {
      const file = path.join(dir, n);
      const text = fs.readFileSync(file, "utf8");
      const title = text.split("\n").find((l) => l.startsWith("# "))?.slice(2).replace(/^Handoff: /, "") ?? n;
      return { file, open: text.startsWith(OPEN), title, mtimeMs: fs.statSync(file).mtimeMs };
    })
    .sort((a, b) => b.mtimeMs - a.mtimeMs || b.file.localeCompare(a.file));
}

export function latestOpenHandoff(cwd: string): HandoffFile | undefined {
  return listHandoffs(cwd).find((h) => h.open);
}

export function markPickedUp(file: string): void {
  const text = fs.readFileSync(file, "utf8");
  if (text.startsWith(OPEN)) fs.writeFileSync(file, DONE + text.slice(OPEN.length), "utf8");
}

function list<T>(items: T[], fmt: (t: T) => string, empty?: string): string[] {
  if (items.length === 0) return empty ? [empty] : [];
  const shown = items.slice(0, MAX_LIST).map(fmt);
  if (items.length > MAX_LIST) shown.push(`- …and ${items.length - MAX_LIST} more`);
  return shown;
}

function quote(text: string): string {
  return text.split("\n").map((l) => (l ? `> ${l}` : ">")).join("\n");
}

function oneLine(s: string): string {
  const flat = s.replace(/\s+/g, " ").trim();
  return flat.length > 90 ? flat.slice(0, 89) + "…" : flat;
}
