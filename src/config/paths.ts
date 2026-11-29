import os from "node:os";
import path from "node:path";
import fs from "node:fs";

export const PENNY_DIR = path.join(os.homedir(), ".penny");
export const CONFIG_FILE = path.join(PENNY_DIR, "config.json");
export const PRICING_FILE = path.join(PENNY_DIR, "pricing.json");
export const LEDGER_FILE = path.join(PENNY_DIR, "ledger.jsonl");
export const SESSIONS_FILE = path.join(PENNY_DIR, "sessions.json");
export const CLOUD_FILE = path.join(PENNY_DIR, "cloud.json");

export function ensurePennyDir(): void {
  fs.mkdirSync(PENNY_DIR, { recursive: true });
}
