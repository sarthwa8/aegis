// Our own session index (~/.penny/sessions.json). We don't parse the SDK's
// internal JSONL store — an index we own is robust to SDK changes and is all
// the REPL needs for a --resume picker and crash recovery.
//
// The file is a versioned wrapper { schemaVersion, sessions[] }. Reads migrate
// the legacy bare-array format transparently. Writes take an advisory lock so
// two terminals can't clobber each other's index.

import fs from "node:fs";
import { z } from "zod";
import { SESSIONS_FILE } from "../config/paths.js";
import { readValidated, writeAtomic, withLock } from "../config/io.js";
import {
  SessionsFileSchema,
  SessionRecordSchema,
  SCHEMA_VERSION,
  type SessionRecord,
} from "../config/schema.js";

export type { SessionRecord } from "../config/schema.js";

// Accept either the current wrapper or the legacy bare array, then normalize.
const LegacyArraySchema = z.array(SessionRecordSchema);
const AnySessionsSchema = z.union([SessionsFileSchema, LegacyArraySchema]);

export function loadSessions(): SessionRecord[] {
  const data = readValidated(SESSIONS_FILE, AnySessionsSchema);
  if (!data) return [];
  return Array.isArray(data) ? data : data.sessions;
}

function writeSessions(sessions: SessionRecord[]): void {
  writeAtomic(SESSIONS_FILE, JSON.stringify({ schemaVersion: SCHEMA_VERSION, sessions }, null, 2));
}

export function upsertSession(rec: SessionRecord): void {
  withLock(SESSIONS_FILE, () => {
    const all = loadSessions();
    const idx = all.findIndex((s) => s.sessionId === rec.sessionId);
    if (idx >= 0) all[idx] = { ...all[idx], ...rec };
    else all.push(rec);
    writeSessions(all);
  });
}

/** Mark a session killed mid-turn so the next launch can offer to resume it. */
export function markInterrupted(sessionId: string): void {
  if (!fs.existsSync(SESSIONS_FILE)) return;
  withLock(SESSIONS_FILE, () => {
    const all = loadSessions();
    const idx = all.findIndex((s) => s.sessionId === sessionId);
    if (idx >= 0) {
      all[idx] = { ...all[idx], interrupted: true, lastActive: new Date().toISOString() };
      writeSessions(all);
    }
  });
}

export function clearInterrupted(sessionId: string): void {
  withLock(SESSIONS_FILE, () => {
    const all = loadSessions();
    const idx = all.findIndex((s) => s.sessionId === sessionId);
    if (idx >= 0 && all[idx].interrupted) {
      all[idx] = { ...all[idx], interrupted: false };
      writeSessions(all);
    }
  });
}

/** Most-recent-first sessions for a given working directory. */
export function sessionsForCwd(cwd: string): SessionRecord[] {
  return loadSessions()
    .filter((s) => s.cwd === cwd)
    .sort((a, b) => Date.parse(b.lastActive) - Date.parse(a.lastActive));
}

export function mostRecentSession(cwd?: string): SessionRecord | undefined {
  const all = cwd
    ? sessionsForCwd(cwd)
    : loadSessions().sort((a, b) => Date.parse(b.lastActive) - Date.parse(a.lastActive));
  return all[0];
}

/** Interrupted sessions in this cwd, newest first — the recovery offer source. */
export function interruptedSessions(cwd: string): SessionRecord[] {
  return sessionsForCwd(cwd).filter((s) => s.interrupted);
}
