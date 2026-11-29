// `penny blame` — which AI session wrote each line of a file, from which prompt.
//
// Works retroactively from the agents' own session logs: every edit an agent
// made records the lines it introduced. A current line is attributed to the
// most recent edit that introduced exactly that text. Trivial lines (blank,
// lone braces, very short) are skipped — they match everywhere and say nothing.

import fs from "node:fs";
import path from "node:path";
import { AGENT_LABEL, loadSessions, type AgentEdit, type AgentId, type AgentSessionInfo } from "./agents/index.js";
import { formatUSD } from "./cost/pricing.js";

export interface Attribution {
  line: number;
  text: string;
  agent?: AgentId;
  sessionId?: string;
  prompt?: string;
  ts?: string;
}

export interface BlameEdit extends AgentEdit {
  agent: AgentId;
  sessionId: string;
}

export function isTrivial(line: string): boolean {
  const t = line.trim();
  return t.length < 4 || /^[{}()[\];,]+$/.test(t) || /^(\/\/|#|\*|\/\*|\*\/)$/.test(t);
}

/** Pure: attribute each line to the latest edit that introduced it. */
export function attribute(lines: string[], edits: BlameEdit[]): Attribution[] {
  const latest = new Map<string, BlameEdit>();
  for (const e of [...edits].sort((a, b) => a.ts.localeCompare(b.ts))) {
    for (const l of e.added) if (!isTrivial(l)) latest.set(l.trim(), e);
  }
  return lines.map((text, i) => {
    if (isTrivial(text)) return { line: i + 1, text };
    const e = latest.get(text.trim());
    return e ? { line: i + 1, text, agent: e.agent, sessionId: e.sessionId, prompt: e.prompt, ts: e.ts } : { line: i + 1, text };
  });
}

export function editsForFile(sessions: AgentSessionInfo[], absFile: string): BlameEdit[] {
  const target = path.resolve(absFile);
  return sessions.flatMap((s) =>
    s.edits.filter((e) => path.resolve(s.cwd || "/", e.file) === target).map((e) => ({ ...e, agent: s.agent, sessionId: s.id })),
  );
}

export interface EditedFile {
  /** Path relative to the folder, as you'd type it. */
  file: string;
  agent: AgentId;
  edits: number;
  lastTs: string;
}

/** Pure: files under `dir` that agents edited, newest first. `exists` filters out deleted files. */
export function aiEditedFiles(sessions: AgentSessionInfo[], dir: string, exists: (abs: string) => boolean): EditedFile[] {
  const root = path.resolve(dir);
  const byFile = new Map<string, EditedFile>();
  for (const s of sessions) {
    for (const e of s.edits) {
      const abs = path.resolve(s.cwd || "/", e.file);
      if (!abs.startsWith(root + path.sep) || !exists(abs)) continue;
      const rel = path.relative(root, abs);
      const f = byFile.get(rel) ?? { file: rel, agent: s.agent, edits: 0, lastTs: "" };
      f.edits += 1;
      if (e.ts > f.lastTs) {
        f.lastTs = e.ts;
        f.agent = s.agent;
      }
      byFile.set(rel, f);
    }
  }
  return [...byFile.values()].sort((a, b) => b.lastTs.localeCompare(a.lastTs));
}

/** Print the files an AI edited here, so a missing or mistyped path still leads somewhere. */
function listEditedFiles(days: number, json?: boolean): void {
  const files = aiEditedFiles(loadSessions({ sinceMs: Date.now() - days * 86_400_000 }), process.cwd(), (p) => fs.existsSync(p));
  if (json) {
    console.log(JSON.stringify(files, null, 2));
    return;
  }
  if (files.length === 0) {
    console.log(`No files in this folder were edited by Claude Code or Codex in the last ${days} days.`);
    return;
  }
  console.log(`\nFiles in this folder an AI edited (last ${days} days):`);
  const width = Math.min(48, Math.max(...files.slice(0, 15).map((f) => f.file.length)));
  for (const f of files.slice(0, 15)) {
    console.log(`  ${f.file.padEnd(width)}  ${AGENT_LABEL[f.agent]} · ${f.edits} edit${f.edits === 1 ? "" : "s"} · ${day(f.lastTs)}`);
  }
  if (files.length > 15) console.log(`  …and ${files.length - 15} more`);
  console.log(`\nTry: penny blame ${files[0].file}`);
}

export interface BlameSummary {
  file: string;
  lines: number;
  meaningful: number;
  attributed: number;
  sessions: { agent: AgentId; sessionId: string; prompt: string; ts: string; lines: number; costUsd?: number }[];
}

export function summarize(file: string, attrs: Attribution[], sessions: AgentSessionInfo[]): BlameSummary {
  const byId = new Map(sessions.map((s) => [s.id, s]));
  const groups = new Map<string, BlameSummary["sessions"][number]>();
  for (const a of attrs) {
    if (!a.sessionId || !a.agent) continue;
    const key = `${a.sessionId}\u0000${a.prompt ?? ""}`;
    const g = groups.get(key) ?? { agent: a.agent, sessionId: a.sessionId, prompt: a.prompt ?? "", ts: a.ts ?? "", lines: 0, costUsd: byId.get(a.sessionId)?.costUsd };
    g.lines += 1;
    if ((a.ts ?? "") > g.ts) g.ts = a.ts ?? "";
    groups.set(key, g);
  }
  return {
    file,
    lines: attrs.length,
    meaningful: attrs.filter((a) => !isTrivial(a.text)).length,
    attributed: attrs.filter((a) => a.sessionId).length,
    sessions: [...groups.values()].sort((a, b) => b.lines - a.lines),
  };
}

function parseTarget(arg: string): { file: string; from?: number; to?: number } {
  const m = /^(.*?):(\d+)(?:-(\d+))?$/.exec(arg);
  if (!m || !fs.existsSync(m[1])) return { file: arg };
  return { file: m[1], from: Number(m[2]), to: Number(m[3] ?? m[2]) };
}

const oneLine = (s: string, n: number) => {
  const f = s.replace(/\s+/g, " ").trim();
  return f.length > n ? f.slice(0, n - 1) + "…" : f;
};
const day = (ts?: string) => (ts ? new Date(ts).toISOString().slice(0, 10) : "");

export function runBlame(opts: { target: string; days: number; json?: boolean }): number {
  if (!opts.target) {
    listEditedFiles(opts.days, opts.json);
    return 0;
  }
  const { file, from, to } = parseTarget(opts.target);
  let text: string;
  try {
    text = fs.readFileSync(file, "utf8");
  } catch {
    console.error(`Can't read ${file}.`);
    listEditedFiles(opts.days);
    return 1;
  }
  const abs = path.resolve(file);
  const sessions = loadSessions({ sinceMs: Date.now() - opts.days * 86_400_000 });
  const edits = editsForFile(sessions, abs);
  const attrs = attribute(text.split("\n"), edits);
  const tty = process.stdout.isTTY;
  const dim = (s: string) => (tty ? `\x1b[2m${s}\x1b[0m` : s);
  const bold = (s: string) => (tty ? `\x1b[1m${s}\x1b[0m` : s);

  if (from !== undefined) {
    const slice = attrs.slice(from - 1, to);
    if (opts.json) {
      console.log(JSON.stringify(slice, null, 2));
      return 0;
    }
    for (const a of slice) {
      const who = a.agent ? `${AGENT_LABEL[a.agent].padEnd(11)} ${day(a.ts)}  ${oneLine(a.prompt ?? "", 48)}` : dim(isTrivial(a.text) ? "" : "not from a tracked AI session");
      console.log(`${String(a.line).padStart(5)}  ${who}`);
      console.log(dim(`       ${oneLine(a.text, 100)}`));
    }
    return 0;
  }

  const sum = summarize(file, attrs, sessions);
  if (opts.json) {
    console.log(JSON.stringify(sum, null, 2));
    return 0;
  }
  console.log("");
  if (edits.length === 0) {
    console.log(`No AI edits to ${file} found in the last ${opts.days} days of Claude Code or Codex history.`);
    return 0;
  }
  const pct = sum.meaningful ? Math.round((sum.attributed / sum.meaningful) * 100) : 0;
  console.log(bold(`${file}: ${sum.attributed} of ${sum.meaningful} lines (${pct}%) trace back to AI sessions`));
  console.log("");
  for (const g of sum.sessions.slice(0, 12)) {
    const cost = g.costUsd !== undefined ? dim(`  ${formatUSD(g.costUsd)}`) : "";
    console.log(`${String(g.lines).padStart(5)} ${g.lines === 1 ? "line " : "lines"}  ${AGENT_LABEL[g.agent].padEnd(11)} ${day(g.ts)}  "${oneLine(g.prompt || "(no prompt recorded)", 50)}"${cost}`);
  }
  console.log(dim(`\nLine by line: penny blame ${file}:1-40`));
  return 0;
}
