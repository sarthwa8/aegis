// Pricing table + lookup. USD per million tokens.
//
// The table only affects the live meter and pre-run estimates — when the SDK
// reports an authoritative cost on a result message, that number wins (see
// meter.ts). Users can patch prices without a release via ~/.penny/pricing.json.

export interface TokenUsage {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens?: number;
  cacheWriteTokens?: number;
}

export interface Rate {
  in: number;
  out: number;
  cacheRead: number;
  cacheWrite: number; // 5-minute cache write, 1.25x input
}

function rate(inPerM: number, outPerM: number, cacheReadPerM = inPerM * 0.1): Rate {
  return { in: inPerM, out: outPerM, cacheRead: cacheReadPerM, cacheWrite: inPerM * 1.25 };
}

// Anthropic first-party prices as of 2026-11. Keys are matched exact-first,
// then by longest prefix, so dated ids price correctly and claude-opus-5-5 can
// never fall through to claude-opus-5. Haiku 5.5's long-prompt tier (>100K) is
// not modeled; the SDK's reported cost covers it.
export const BUILTIN_PRICING: Readonly<Record<string, Rate>> = {
  "claude-fable-5-2": rate(8, 40, 0.2),
  "claude-fable-5-1": rate(10, 50),
  "claude-fable-5": rate(10, 50),
  "claude-mythos-5-2": rate(8, 40, 0.2),
  "claude-mythos-5-1": rate(10, 50),
  "claude-opus-5-5": rate(4, 20, 0.2),
  "claude-opus-5": rate(5, 25),
  "claude-opus-4-8": rate(5, 25),
  "claude-opus-4-7": rate(5, 25),
  "claude-opus-4-6": rate(5, 25),
  "claude-opus-4-5": rate(5, 25),
  "claude-sonnet-5-5": rate(2, 10, 0.1),
  "claude-sonnet-5": rate(2, 10),
  "claude-sonnet-4-6": rate(3, 15),
  "claude-sonnet-4-5": rate(3, 15),
  "claude-haiku-5-5": rate(0.1, 0.5),
  "claude-haiku-4-5": rate(1, 5),
};

let overrides: Record<string, Rate> = {};

/** Merge user-supplied price overrides (from ~/.penny/pricing.json). */
export function setPricingOverrides(table: Record<string, Rate>): void {
  overrides = table;
}

/**
 * Resolve the rate for a model id: exact match first, then longest prefix.
 * Longest prefix wins so an id can never accidentally price as a shorter
 * sibling (the -flash vs -flash-lite bug class).
 */
export function resolveRate(model: string): Rate | undefined {
  const table = { ...BUILTIN_PRICING, ...overrides };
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

/** Model ids with a built-in price, for `penny models` and error hints. */
export function knownModels(): string[] {
  return Object.keys({ ...BUILTIN_PRICING, ...overrides });
}

export function formatUSD(n: number): string {
  if (n >= 0.995) return `$${n.toFixed(2)}`;
  return `$${n.toFixed(4)}`;
}
