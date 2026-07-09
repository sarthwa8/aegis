// Our own session index (~/.aegis/sessions.json). We don't parse the SDK's
// internal JSONL store — an index we own is robust to SDK changes and is all
// the REPL needs for a --resume picker.

import fs from "node:fs";
import { SESSIONS_FILE, ensureAegisDir } from "../config/paths.js";

export interface SessionRecord {
  sessionId: string;
  cwd: string;
  firstPrompt: string;
  model: string;
  startedAt: string;
  lastActive: string;
}

export function loadSessions(): SessionRecord[] {
  try {
    return JSON.parse(fs.readFileSync(SESSIONS_FILE, "utf8")) as SessionRecord[];
  } catch {
    return [];
  }
}

export function upsertSession(rec: SessionRecord): void {
  ensureAegisDir();
  const all = loadSessions();
  const idx = all.findIndex((s) => s.sessionId === rec.sessionId);
  if (idx >= 0) {
    all[idx] = { ...all[idx], ...rec, lastActive: rec.lastActive };
  } else {
    all.push(rec);
  }
  fs.writeFileSync(SESSIONS_FILE, JSON.stringify(all, null, 2), "utf8");
}

/** Most-recent-first sessions for a given working directory. */
export function sessionsForCwd(cwd: string): SessionRecord[] {
  return loadSessions()
    .filter((s) => s.cwd === cwd)
    .sort((a, b) => Date.parse(b.lastActive) - Date.parse(a.lastActive));
}

export function mostRecentSession(cwd?: string): SessionRecord | undefined {
  const all = cwd ? sessionsForCwd(cwd) : loadSessions().sort((a, b) => Date.parse(b.lastActive) - Date.parse(a.lastActive));
  return all[0];
}
