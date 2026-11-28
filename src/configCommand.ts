// `aegis config` — read and write ~/.aegis/config.json without hand-editing.

import { CONFIG_FILE } from "./config/paths.js";
import { DEFAULT_MODEL, loadRawConfig, saveConfig } from "./config/settings.js";
import type { AegisConfig } from "./config/settings.js";
import { parseUsd } from "./args.js";
import { formatUSD, isUnpriced } from "./cost/pricing.js";

const KEYS = {
  model: "defaultModel",
  budget: "defaultBudgetUsd",
} as const satisfies Record<string, keyof AegisConfig>;

type Key = keyof typeof KEYS;

function asKey(raw: string): Key | undefined {
  return (Object.keys(KEYS) as Key[]).find((k) => k === raw);
}

export function runConfigShow(): number {
  const raw = loadRawConfig() ?? {};
  console.log("");
  console.log(`  model    ${raw.defaultModel ?? `${DEFAULT_MODEL}  (default)`}`);
  console.log(`  budget   ${raw.defaultBudgetUsd !== undefined ? `${formatUSD(raw.defaultBudgetUsd)} per session` : "none — sessions are unbudgeted unless you pass --budget"}`);
  console.log(`\n  ${CONFIG_FILE}`);
  console.log("  Change with: aegis config set budget 2   ·   aegis config set model claude-sonnet-5-5\n");
  return 0;
}

export function runConfigSet(rawKey: string, value: string): number {
  const key = asKey(rawKey);
  if (!key) return unknownKey(rawKey);
  const cfg: AegisConfig = { ...(loadRawConfig() ?? {}) };
  if (key === "budget") {
    try {
      cfg.defaultBudgetUsd = parseUsd(value);
    } catch (err) {
      console.error((err as Error).message);
      return 1;
    }
  } else {
    cfg.defaultModel = value.trim();
    if (isUnpriced(cfg.defaultModel)) {
      console.error(`Warning: no price known for "${cfg.defaultModel}" — the meter will show it as unpriced.`);
    }
  }
  saveConfig(cfg);
  console.log(key === "budget" ? `Default budget set to ${formatUSD(cfg.defaultBudgetUsd!)} per session.` : `Default model set to ${cfg.defaultModel}.`);
  return 0;
}

export function runConfigUnset(rawKey: string): number {
  const key = asKey(rawKey);
  if (!key) return unknownKey(rawKey);
  const cfg: AegisConfig = { ...(loadRawConfig() ?? {}) };
  delete cfg[KEYS[key]];
  saveConfig(cfg);
  console.log(key === "budget" ? "Default budget removed." : `Default model reset to ${DEFAULT_MODEL}.`);
  return 0;
}

function unknownKey(raw: string): number {
  console.error(`Unknown setting "${raw}". Settings: ${Object.keys(KEYS).join(", ")}.`);
  return 1;
}
