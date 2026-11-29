// Shared persistence helpers: validated reads, atomic writes, and an advisory
// lock for read-modify-write files. Keeps the "trust the data" guarantees in
// one place instead of scattered try/catch blocks.

import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import { ConfigError, formatZodError } from "./schema.js";

/**
 * Read + JSON-parse + schema-validate a file.
 * - Missing file → `undefined` (a legitimate "no config yet" state).
 * - Present but malformed/invalid → throws ConfigError (fail loud).
 */
export function readValidated<T>(file: string, schema: z.ZodType<T>): T | undefined {
  let raw: string;
  try {
    raw = fs.readFileSync(file, "utf8");
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw new ConfigError(file, (err as Error).message);
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (err) {
    throw new ConfigError(file, `not valid JSON (${(err as Error).message})`);
  }
  const result = schema.safeParse(parsed);
  if (!result.success) {
    throw new ConfigError(file, formatZodError(result.error));
  }
  return result.data;
}

/**
 * Atomic write: write to a temp file in the same directory, then rename over
 * the target. Rename is atomic on POSIX, so a reader never sees a half-written
 * file and a crash mid-write leaves the previous version intact.
 */
export function writeAtomic(file: string, data: string): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, data, "utf8");
  fs.renameSync(tmp, file);
}

/**
 * Advisory lock via an exclusive lockfile, with stale-lock reclaim. Used for
 * read-modify-write files (the sessions index) so two Penny instances in
 * different terminals can't clobber each other. Appends (the ledger) don't
 * need this — O_APPEND makes them atomic per write.
 */
export function withLock<T>(file: string, fn: () => T, opts?: { staleMs?: number; retries?: number }): T {
  const lockPath = `${file}.lock`;
  const staleMs = opts?.staleMs ?? 10_000;
  const retries = opts?.retries ?? 50;
  fs.mkdirSync(path.dirname(file), { recursive: true });

  let held = false;
  for (let attempt = 0; attempt < retries && !held; attempt++) {
    try {
      const fd = fs.openSync(lockPath, "wx"); // exclusive create; fails if exists
      fs.writeSync(fd, String(process.pid));
      fs.closeSync(fd);
      held = true;
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== "EEXIST") throw err;
      // Someone holds it — reclaim if the lock is stale, else spin briefly.
      try {
        const age = Date.now() - fs.statSync(lockPath).mtimeMs;
        if (age > staleMs) {
          fs.rmSync(lockPath, { force: true });
          continue;
        }
      } catch {
        // lock vanished between calls; retry
      }
      sleepSyncSmall();
    }
  }

  try {
    return fn();
  } finally {
    if (held) fs.rmSync(lockPath, { force: true });
  }
}

// A tiny synchronous spin (~2ms) using Atomics — no busy-CPU, no async.
function sleepSyncSmall(): void {
  const shared = new Int32Array(new SharedArrayBuffer(4));
  Atomics.wait(shared, 0, 0, 2);
}
