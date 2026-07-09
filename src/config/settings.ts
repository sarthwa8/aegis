import fs from "node:fs";
import { CONFIG_FILE, PRICING_FILE, ensureAegisDir } from "./paths.js";
import { setPricingOverrides, type Rate } from "../cost/pricing.js";

export interface AegisConfig {
  defaultModel?: string;
  defaultBudgetUsd?: number;
}

const DEFAULTS: AegisConfig = {
  defaultModel: "claude-sonnet-5",
};

export function loadConfig(): AegisConfig {
  try {
    const raw = fs.readFileSync(CONFIG_FILE, "utf8");
    return { ...DEFAULTS, ...(JSON.parse(raw) as AegisConfig) };
  } catch {
    return { ...DEFAULTS };
  }
}

export function saveConfig(config: AegisConfig): void {
  ensureAegisDir();
  fs.writeFileSync(CONFIG_FILE, JSON.stringify(config, null, 2), "utf8");
}

/** Load ~/.aegis/pricing.json overrides into the pricing table, if present. */
export function loadPricingOverrides(): void {
  try {
    const raw = fs.readFileSync(PRICING_FILE, "utf8");
    const table = JSON.parse(raw) as Record<string, Rate>;
    setPricingOverrides(table);
  } catch {
    // no overrides
  }
}
