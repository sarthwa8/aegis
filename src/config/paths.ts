import os from "node:os";
import path from "node:path";
import fs from "node:fs";

export const AEGIS_DIR = path.join(os.homedir(), ".aegis");
export const CONFIG_FILE = path.join(AEGIS_DIR, "config.json");
export const PRICING_FILE = path.join(AEGIS_DIR, "pricing.json");
export const LEDGER_FILE = path.join(AEGIS_DIR, "ledger.jsonl");
export const SESSIONS_FILE = path.join(AEGIS_DIR, "sessions.json");
export const CLOUD_FILE = path.join(AEGIS_DIR, "cloud.json");

export function ensureAegisDir(): void {
  fs.mkdirSync(AEGIS_DIR, { recursive: true });
}
