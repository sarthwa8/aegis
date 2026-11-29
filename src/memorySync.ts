// One memory for every agent. Notes live in .penny/memory.md; `penny memory
// sync` writes them into each agent's own instruction file inside a managed
// block, leaving everything else in those files untouched.

import fs from "node:fs";
import path from "node:path";
import { addMemory, forgetMemory, readMemory } from "./memory.js";

export interface Target {
  file: string;
  agents: string;
  /** Written even if the file doesn't exist yet. */
  always: boolean;
  /** Present when this file/folder exists, meaning the agent is in use. */
  detect?: string;
  cursorRule?: boolean;
}

export const TARGETS: Target[] = [
  { file: "CLAUDE.md", agents: "Claude Code", always: true },
  { file: "AGENTS.md", agents: "Codex, OpenCode, Cursor and more", always: true },
  { file: "GEMINI.md", agents: "Gemini CLI", always: false, detect: "GEMINI.md" },
  { file: ".cursor/rules/penny.mdc", agents: "Cursor", always: false, detect: ".cursor", cursorRule: true },
  { file: ".github/copilot-instructions.md", agents: "GitHub Copilot", always: false, detect: ".github/copilot-instructions.md" },
];

const START = "<!-- penny:memory:start (managed by Penny; edit .penny/memory.md, then run `penny memory sync`) -->";
const END = "<!-- penny:memory:end -->";

export function renderBlock(notes: string[]): string {
  return [START, "## Project notes", "", ...notes.map((n) => `- ${n}`), END].join("\n");
}

/** Pure: put the managed block into `existing`, replacing a previous one. */
export function applyBlock(existing: string, notes: string[], opts: { cursorRule?: boolean } = {}): string {
  const block = renderBlock(notes);
  const re = new RegExp(`${escape(START.slice(0, 26))}[\\s\\S]*?${escape(END)}`);
  if (re.test(existing)) return existing.replace(re, block);
  if (!existing.trim()) {
    const head = opts.cursorRule ? "---\ndescription: Project notes synced by Penny\nalwaysApply: true\n---\n\n" : "";
    return `${head}${block}\n`;
  }
  return `${existing.replace(/\s*$/, "")}\n\n${block}\n`;
}

function escape(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function activeTargets(dir: string, all: boolean): Target[] {
  return TARGETS.filter((t) => all || t.always || (t.detect && fs.existsSync(path.join(dir, t.detect))));
}

export interface SyncResult {
  file: string;
  agents: string;
  status: "written" | "unchanged" | "out-of-date";
}

export function syncMemory(dir: string, opts: { all?: boolean; check?: boolean } = {}): SyncResult[] {
  const notes = readMemory(dir);
  return activeTargets(dir, Boolean(opts.all)).map((t) => {
    const file = path.join(dir, t.file);
    const before = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "";
    const after = applyBlock(before, notes, { cursorRule: t.cursorRule });
    if (after === before) return { file: t.file, agents: t.agents, status: "unchanged" as const };
    if (opts.check) return { file: t.file, agents: t.agents, status: "out-of-date" as const };
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, after, "utf8");
    return { file: t.file, agents: t.agents, status: "written" as const };
  });
}

export function runMemory(opts: { action?: string; args: string[]; all?: boolean }): number {
  const dir = process.cwd();
  const action = opts.action ?? "list";
  const report = (r: SyncResult[]) => {
    const label = { written: "updated", unchanged: "up to date", "out-of-date": "out of date" } as const;
    for (const x of r) console.log(`  ${label[x.status].padEnd(11)} ${x.file.padEnd(32)} ${x.agents}`);
  };

  if (action === "add") {
    const note = opts.args.join(" ").trim();
    if (!note) {
      console.error('Usage: penny memory add "use pnpm, never npm"');
      return 1;
    }
    addMemory(dir, note);
    console.log(`Saved: ${note}`);
    report(syncMemory(dir, { all: opts.all }));
    return 0;
  }
  if (action === "remove") {
    const removed = forgetMemory(dir, Number(opts.args[0]));
    if (!removed) {
      console.error("No such note. See: penny memory");
      return 1;
    }
    console.log(`Removed: ${removed}`);
    report(syncMemory(dir, { all: opts.all }));
    return 0;
  }
  if (action === "sync") {
    console.log("");
    report(syncMemory(dir, { all: opts.all }));
    console.log("");
    return 0;
  }
  if (action === "check") {
    const r = syncMemory(dir, { all: opts.all, check: true });
    const stale = r.filter((x) => x.status === "out-of-date");
    if (stale.length) {
      report(r);
      console.error("\nAgent instruction files are out of sync with .penny/memory.md. Run: penny memory sync");
      return 1;
    }
    console.log("All agent instruction files match .penny/memory.md.");
    return 0;
  }

  const notes = readMemory(dir);
  console.log("");
  if (notes.length === 0) {
    console.log('  No project notes yet. Add one and every agent sees it:\n\n    penny memory add "use pnpm, never npm"\n');
    return 0;
  }
  notes.forEach((n, i) => console.log(`  ${i + 1}. ${n}`));
  console.log("\n  Synced into:");
  report(syncMemory(dir, { all: opts.all, check: true }));
  console.log("\n  penny memory add \"…\"  ·  penny memory remove <n>  ·  penny memory sync --all\n");
  return 0;
}
