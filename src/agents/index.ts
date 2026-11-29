// Discover and read sessions from every supported agent on this machine.

import fs from "node:fs";
import path from "node:path";
import { claudeSessionFiles, parseClaudeSession } from "./claude.js";
import { codexSessionFiles, parseCodexSession } from "./codex.js";
import type { AgentId, AgentSessionInfo } from "./types.js";

export * from "./types.js";

const READERS: Record<AgentId, { files: (sinceMs: number) => string[]; parse: (text: string, file: string) => AgentSessionInfo }> = {
  "claude-code": { files: claudeSessionFiles, parse: parseClaudeSession },
  codex: { files: codexSessionFiles, parse: parseCodexSession },
};

export function loadSessions(opts: { sinceMs: number; agents?: AgentId[] }): AgentSessionInfo[] {
  const out: AgentSessionInfo[] = [];
  for (const agent of opts.agents ?? (Object.keys(READERS) as AgentId[])) {
    const r = READERS[agent];
    for (const file of r.files(opts.sinceMs)) {
      try {
        out.push(r.parse(fs.readFileSync(file, "utf8"), file));
      } catch {
        // unreadable file: skip
      }
    }
  }
  return out.sort((a, b) => b.lastAt.localeCompare(a.lastAt));
}

/** Sessions that ran in `dir` (or below it), or edited files there from elsewhere. */
export function sessionsIn(sessions: AgentSessionInfo[], dir: string): AgentSessionInfo[] {
  const d = path.resolve(dir);
  const inside = (p: string) => p === d || p.startsWith(d + path.sep);
  return sessions.filter(
    (s) => (s.cwd && inside(path.resolve(s.cwd))) || s.edits.some((e) => inside(path.resolve(s.cwd || "/", e.file))),
  );
}
