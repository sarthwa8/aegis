import { CONFIG_FILE, PRICING_FILE, ensurePennyDir } from "./paths.js";
import { setPricingOverrides } from "../cost/pricing.js";
import {
  ConfigSchema,
  PricingOverridesSchema,
  SCHEMA_VERSION,
  ConfigError,
  type PennyConfig,
} from "./schema.js";
import { readValidated, writeAtomic } from "./io.js";

export type { PennyConfig } from "./schema.js";

export const DEFAULT_MODEL = "claude-opus-5-5";

const DEFAULTS: PennyConfig = {
  defaultModel: DEFAULT_MODEL,
};

/**
 * Load ~/.penny/config.json. Missing file → defaults. A present-but-invalid
 * file throws ConfigError — we fail loud rather than silently run unbudgeted.
 * Callers surface the message and exit (see cli.ts).
 */
export function loadConfig(): PennyConfig {
  return { ...DEFAULTS, ...(loadRawConfig() ?? {}) };
}

/** Only what the user wrote — no defaults merged in. */
export function loadRawConfig(): PennyConfig | undefined {
  return readValidated(CONFIG_FILE, ConfigSchema);
}

export function saveConfig(config: PennyConfig): void {
  ensurePennyDir();
  const { schemaVersion: _ignored, ...rest } = config;
  writeAtomic(CONFIG_FILE, JSON.stringify({ schemaVersion: SCHEMA_VERSION, ...rest }, null, 2) + "\n");
}

/**
 * Load ~/.penny/pricing.json overrides. Pricing is display-only (the SDK's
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
