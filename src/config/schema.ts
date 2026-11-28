// Schema versions + zod validators for everything persisted under ~/.aegis/.
//
// Why this exists: Aegis is a budget tool, so silently misreading a config
// (e.g. a typo'd defaultBudgetUsd dropped to undefined → an unbudgeted run) is
// the one class of failure it cannot ship. Every on-disk shape is validated;
// every file carries a schemaVersion so a future release can migrate rather
// than corrupt older data.

import { z } from "zod";

/** Bump when an on-disk shape changes; add a migration in migrate.ts. */
export const SCHEMA_VERSION = 1;

export const RateSchema = z.object({
  in: z.number().nonnegative(),
  out: z.number().nonnegative(),
  cacheRead: z.number().nonnegative(),
  cacheWrite: z.number().nonnegative(),
});

export const ConfigSchema = z.object({
  schemaVersion: z.number().int().positive().optional(),
  defaultModel: z.string().min(1).optional(),
  // The load-bearing field: a positive dollar amount or nothing. Never 0,
  // never a string, never NaN — those would silently disable budgeting.
  defaultBudgetUsd: z.number().positive().optional(),
  /** Per-session cap the Claude Code guard hook enforces. */
  claudeCodeBudgetUsd: z.number().positive().optional(),
});
export type AegisConfig = z.infer<typeof ConfigSchema>;

export const PricingOverridesSchema = z.record(z.string(), RateSchema);
export type PricingOverrides = z.infer<typeof PricingOverridesSchema>;

export const LedgerRecordSchema = z.object({
  v: z.number().int().positive().optional(), // schema version of the record
  ts: z.string(),
  projectDir: z.string(),
  sessionId: z.string(),
  model: z.string(),
  usage: z.object({
    input: z.number(),
    output: z.number(),
    cacheRead: z.number(),
    cacheWrite: z.number(),
  }),
  costUsd: z.number(),
  // Tamper-evidence: each record commits to the previous record's hash.
  // Optional so pre-chain (legacy) records still validate.
  prevHash: z.string().optional(),
  hash: z.string().optional(),
});
export type LedgerRecord = z.infer<typeof LedgerRecordSchema>;

export const SessionRecordSchema = z.object({
  sessionId: z.string(),
  cwd: z.string(),
  firstPrompt: z.string(),
  model: z.string(),
  startedAt: z.string(),
  lastActive: z.string(),
  /** Set when a session was killed mid-turn; lets the next launch offer recovery. */
  interrupted: z.boolean().optional(),
  /** Git branch the session ran on, for `aegis spend --by branch`. */
  branch: z.string().optional(),
});
export type SessionRecord = z.infer<typeof SessionRecordSchema>;

export const SessionsFileSchema = z.object({
  schemaVersion: z.number().int().positive(),
  sessions: z.array(SessionRecordSchema),
});

/** Raised when a persisted file exists but fails to parse or validate. */
export class ConfigError extends Error {
  constructor(
    readonly file: string,
    readonly detail: string,
  ) {
    super(`${file} is invalid: ${detail}`);
    this.name = "ConfigError";
  }
}

/** Flatten a ZodError into a short, human-readable reason. */
export function formatZodError(err: z.ZodError): string {
  return err.issues
    .map((i) => {
      const path = i.path.join(".") || "(root)";
      return `${path}: ${i.message}`;
    })
    .join("; ");
}
