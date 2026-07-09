// Pricing table + lookup. USD per million tokens.
//
// The table only affects the live meter and pre-run estimates — when the SDK
// reports an authoritative cost on a result message, that number wins (see
// meter.ts). Users can patch prices without a release via ~/.aegis/pricing.json.

export interface TokenUsage {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens?: number;
  cacheWriteTokens?: number;
}

export interface Rate {
  in: number;
  out: number;
  cacheRead: number; // ~0.1x input rate
  cacheWrite: number; // ~1.25x input rate (5m TTL)
}

function rate(inPerM: number, outPerM: number): Rate {
  return {
    in: inPerM,
    out: outPerM,
    cacheRead: inPerM * 0.1,
    cacheWrite: inPerM * 1.25,
  };
}

// Claude model prices as of 2026-07. Keys are matched exact-first, then by
// longest prefix, so dated ids like claude-haiku-4-5-20251001 price correctly.
const PRICING: Record<string, Rate> = {
  "claude-fable-5": rate(10.0, 50.0),
  "claude-opus-4-8": rate(5.0, 25.0),
  "claude-opus-4-7": rate(5.0, 25.0),
  "claude-opus-4-6": rate(5.0, 25.0),
  "claude-opus-4-5": rate(5.0, 25.0),
  "claude-sonnet-5": rate(3.0, 15.0),
  "claude-sonnet-4-6": rate(3.0, 15.0),
  "claude-sonnet-4-5": rate(3.0, 15.0),
  "claude-haiku-4-5": rate(1.0, 5.0),
};

let overrides: Record<string, Rate> = {};

/** Merge user-supplied price overrides (from ~/.aegis/pricing.json). */
export function setPricingOverrides(table: Record<string, Rate>): void {
  overrides = table;
}

/**
 * Resolve the rate for a model id: exact match first, then longest prefix.
 * Longest prefix wins so an id can never accidentally price as a shorter
 * sibling (the -flash vs -flash-lite bug class).
 */
export function resolveRate(model: string): Rate | undefined {
  const table = { ...PRICING, ...overrides };
  if (table[model]) return table[model];
  let best: Rate | undefined;
  let bestLen = -1;
  for (const [key, value] of Object.entries(table)) {
    if (model.startsWith(key) && key.length > bestLen) {
      best = value;
      bestLen = key.length;
    }
  }
  return best;
}

/** Dollar cost of usage for a model. Unknown models cost 0 (and the UI flags it). */
export function costUSD(model: string, u: TokenUsage): number {
  const r = resolveRate(model);
  if (!r) return 0;
  return (
    (u.inputTokens / 1e6) * r.in +
    (u.outputTokens / 1e6) * r.out +
    ((u.cacheReadTokens ?? 0) / 1e6) * r.cacheRead +
    ((u.cacheWriteTokens ?? 0) / 1e6) * r.cacheWrite
  );
}

/** True when we have no price for the model — meter shows "unpriced" instead of $0.00. */
export function isUnpriced(model: string): boolean {
  return resolveRate(model) === undefined;
}

export function formatUSD(n: number): string {
  if (n >= 0.995) return `$${n.toFixed(2)}`;
  return `$${n.toFixed(4)}`;
}
