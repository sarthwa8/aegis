// Project memory: short notes you want every future session to know ("use
// pnpm", "never touch generated/"), saved with /remember and stored in
// <project>/.penny/memory.md as a bullet list you can edit or commit.
//
// Notes are appended to the system prompt, which is paid for (from the prompt
// cache) on every request, so memory is deliberately kept small.

import fs from "node:fs";
import path from "node:path";

export const MEMORY_SOFT_LIMIT_CHARS = 4_000;

export function memoryFile(cwd: string): string {
  return path.join(cwd, ".penny", "memory.md");
}

export function readMemory(cwd: string): string[] {
  let text: string;
  try {
    text = fs.readFileSync(memoryFile(cwd), "utf8");
  } catch {
    return [];
  }
  return text
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l.startsWith("- "))
    .map((l) => l.slice(2).trim())
    .filter(Boolean);
}

function writeMemory(cwd: string, notes: string[]): void {
  const file = memoryFile(cwd);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const body = [
    "# Project memory",
    "",
    "Notes Penny adds to every session in this project. Edit freely; one note per bullet.",
    "",
    ...notes.map((n) => `- ${n}`),
    "",
  ].join("\n");
  fs.writeFileSync(file, body, "utf8");
}

export function addMemory(cwd: string, note: string): string[] {
  const clean = note.replace(/\s+/g, " ").trim();
  const notes = readMemory(cwd);
  if (clean && !notes.includes(clean)) notes.push(clean);
  writeMemory(cwd, notes);
  return notes;
}

/** Remove note number `n` (1-based). Returns the removed note, if any. */
export function forgetMemory(cwd: string, n: number): string | undefined {
  const notes = readMemory(cwd);
  if (!(n >= 1 && n <= notes.length)) return undefined;
  const [removed] = notes.splice(n - 1, 1);
  writeMemory(cwd, notes);
  return removed;
}

/** System-prompt addition for this project, or undefined when there is no memory. */
export function memoryPrompt(notes: string[]): string | undefined {
  if (notes.length === 0) return undefined;
  return [
    "# Project memory",
    "The developer saved these notes for every session in this project. Follow them unless asked otherwise:",
    ...notes.map((n) => `- ${n}`),
  ].join("\n");
}

export function memorySize(notes: string[]): number {
  return notes.reduce((sum, n) => sum + n.length + 3, 0);
}
