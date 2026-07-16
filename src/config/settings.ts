import { CONFIG_FILE, PRICING_FILE, ensureAegisDir } from "./paths.js";
import { setPricingOverrides } from "../cost/pricing.js";
import {
  ConfigSchema,
  PricingOverridesSchema,
  SCHEMA_VERSION,
  ConfigError,
  type AegisConfig,
} from "./schema.js";
import { readValidated, writeAtomic } from "./io.js";

export type { AegisConfig } from "./schema.js";

const DEFAULTS: AegisConfig = {
  defaultModel: "claude-sonnet-5",
};

/**
 * Load ~/.aegis/config.json. Missing file → defaults. A present-but-invalid
 * file throws ConfigError — we fail loud rather than silently run unbudgeted.
 * Callers surface the message and exit (see cli.ts).
 */
export function loadConfig(): AegisConfig {
  const loaded = readValidated(CONFIG_FILE, ConfigSchema);
  return loaded ? { ...DEFAULTS, ...loaded } : { ...DEFAULTS };
}

export function saveConfig(config: AegisConfig): void {
  ensureAegisDir();
  writeAtomic(CONFIG_FILE, JSON.stringify({ schemaVersion: SCHEMA_VERSION, ...config }, null, 2));
}

/**
 * Load ~/.aegis/pricing.json overrides. Pricing is display-only (the SDK's
 * reported cost is authoritative for billing), so a bad overrides file is a
 * warning, not a hard failure — we keep the shipped table and continue.
 */
export function loadPricingOverrides(): void {
  try {
    const table = readValidated(PRICING_FILE, PricingOverridesSchema);
    if (table) setPricingOverrides(table);
  } catch (err) {
    if (err instanceof ConfigError) {
      process.stderr.write(`Warning: ${err.message}\nUsing built-in pricing.\n`);
    } else {
      throw err;
    }
  }
}
