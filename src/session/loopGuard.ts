// Loop guard: catches the agent stuck retrying — the most expensive way a
// session goes wrong, because every retry re-reads the whole growing context.
//
// Trips when the same call (tool + identical input) fails N times in a row,
// or when the same call repeats M times within a short window regardless of
// outcome. It trips at most once per user prompt; the user decides what next.

export interface LoopTrip {
  tool: string;
  summary: string;
  reason: "failing" | "repeating";
  count: number;
}

export interface LoopGuardOptions {
  maxFailures: number;
  maxRepeats: number;
  window: number;
}

const DEFAULTS: LoopGuardOptions = { maxFailures: 3, maxRepeats: 5, window: 10 };

export function stableKey(name: string, input: unknown): string {
  const sort = (v: unknown): unknown =>
    Array.isArray(v)
      ? v.map(sort)
      : v && typeof v === "object"
        ? Object.fromEntries(Object.keys(v as object).sort().map((k) => [k, sort((v as Record<string, unknown>)[k])]))
        : v;
  return `${name}:${JSON.stringify(sort(input))}`;
}

export class LoopGuard {
  private opts: LoopGuardOptions;
  private calls = new Map<string, { key: string; tool: string; summary: string }>();
  private recent: string[] = [];
  private failures = new Map<string, number>();
  private tripped = false;
  enabled = true;

  constructor(opts: Partial<LoopGuardOptions> = {}) {
    this.opts = { ...DEFAULTS, ...opts };
  }

  /** A new user prompt: the user has weighed in, so start fresh. */
  reset(): void {
    this.recent = [];
    this.failures.clear();
    this.tripped = false;
  }

  recordCall(id: string, tool: string, input: unknown, summary: string): LoopTrip | undefined {
    const key = stableKey(tool, input);
    this.calls.set(id, { key, tool, summary });
    this.recent.push(key);
    if (this.recent.length > this.opts.window) this.recent.shift();
    const repeats = this.recent.filter((k) => k === key).length;
    if (repeats >= this.opts.maxRepeats) return this.trip({ tool, summary, reason: "repeating", count: repeats });
    return undefined;
  }

  recordResult(id: string, isError: boolean): LoopTrip | undefined {
    const call = this.calls.get(id);
    if (!call) return undefined;
    this.calls.delete(id);
    if (!isError) {
      this.failures.delete(call.key);
      return undefined;
    }
    const n = (this.failures.get(call.key) ?? 0) + 1;
    this.failures.set(call.key, n);
    if (n >= this.opts.maxFailures) return this.trip({ tool: call.tool, summary: call.summary, reason: "failing", count: n });
    return undefined;
  }

  private trip(t: LoopTrip): LoopTrip | undefined {
    if (!this.enabled || this.tripped) return undefined;
    this.tripped = true;
    return t;
  }
}

export function describeTrip(t: LoopTrip): string {
  const what = t.summary ? `${t.tool} ${t.summary}` : t.tool;
  const why = t.reason === "failing" ? `failed ${t.count} times in a row` : `ran ${t.count} times in a short span`;
  return `Loop guard: ${what} ${why}. Paused so it stops spending. Tell the agent what to try differently, or say "continue". (/loopguard off disables this.)`;
}
