// Read a Claude Code session transcript (~/.claude/projects/<project>/<session>.jsonl)
// and price it with Aegis's table. Pure: text in, summary out — shared by the
// status line, the budget guard, `aegis cc spend`, and the web Spend Explorer.
//
// Claude Code writes one line per event. Assistant lines carry the API
// message's `usage`; a response with several content blocks is written as
// several lines sharing `message.id` with identical usage, so usage is keyed
// by id and counted once. Prices are list prices: for subscription plans this
// is the API-equivalent cost, not a bill.

import { costUSD, resolveRate, type TokenUsage } from "../cost/pricing.js";

export interface ModelSpend {
  costUsd: number;
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
}

export interface TranscriptSummary {
  sessionId: string;
  cwd: string;
  gitBranch: string;
  firstPrompt: string;
  startedAt: string;
  lastAt: string;
  /** Prompts the user typed (tool results and meta lines excluded). */
  prompts: number;
  /** Distinct API responses. */
  responses: number;
  costUsd: number;
  byModel: Record<string, ModelSpend>;
  /** Cost per local calendar day (YYYY-MM-DD). */
  byDay: Record<string, number>;
  /** Tokens the main conversation read on its latest request. */
  contextTokens: number;
  /** Models seen without a known price (their cost counts as 0). */
  unpricedModels: string[];
}

interface UsageLine {
  model: string;
  ts: string;
  sidechain: boolean;
  usage: TokenUsage;
}

export function localDay(ts: string): string {
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return "unknown";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function promptText(content: unknown): string | undefined {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return undefined;
  if (content.some((b) => (b as { type?: string })?.type === "tool_result")) return undefined;
  const text = content
    .filter((b) => (b as { type?: string })?.type === "text")
    .map((b) => (b as { text?: string }).text ?? "")
    .join("\n");
  return text || undefined;
}

function isRealPrompt(text: string): boolean {
  const t = text.trimStart();
  // Slash-command plumbing, hook output and system reminders are not prompts.
  return t.length > 0 && !t.startsWith("<") && !t.startsWith("Caveat:");
}

/**
 * Summarize one transcript file. Pass a shared `seen` set when summarizing
 * several files so an API response recorded in more than one never counts twice.
 */
export function summarizeTranscript(text: string, opts: { seen?: Set<string>; sinceMs?: number } | Set<string> = {}): TranscriptSummary {
  const { seen, sinceMs } = opts instanceof Set ? { seen: opts, sinceMs: undefined } : opts;
  const s: TranscriptSummary = {
    sessionId: "",
    cwd: "",
    gitBranch: "",
    firstPrompt: "",
    startedAt: "",
    lastAt: "",
    prompts: 0,
    responses: 0,
    costUsd: 0,
    byModel: {},
    byDay: {},
    contextTokens: 0,
    unpricedModels: [],
  };
  const usages = new Map<string, UsageLine>();
  let anon = 0;
  let lastMainContext = 0;
  let lastMainTs = "";

  for (const line of text.split("\n")) {
    if (!line.includes('"type":"assistant"') && !line.includes('"type":"user"') && !line.includes('"type": "')) continue;
    let o: Record<string, unknown>;
    try {
      o = JSON.parse(line);
    } catch {
      continue; // torn last line while Claude Code is still writing
    }
    const ts = typeof o.timestamp === "string" ? o.timestamp : "";
    if (ts) {
      if (!s.startedAt || ts < s.startedAt) s.startedAt = ts;
      if (ts > s.lastAt) s.lastAt = ts;
    }
    if (!s.sessionId && typeof o.sessionId === "string") s.sessionId = o.sessionId;
    if (!s.cwd && typeof o.cwd === "string") s.cwd = o.cwd;
    if (typeof o.gitBranch === "string" && o.gitBranch) s.gitBranch = o.gitBranch;

    const msg = o.message as Record<string, unknown> | undefined;
    if (o.type === "user" && msg && !o.isMeta && !o.isSidechain) {
      const p = promptText(msg.content);
      if (p && isRealPrompt(p)) {
        s.prompts += 1;
        if (!s.firstPrompt) s.firstPrompt = p.trim();
      }
    } else if (o.type === "assistant" && msg) {
      const u = msg.usage as Record<string, number> | undefined;
      if (!u) continue;
      const usage: TokenUsage = {
        inputTokens: u.input_tokens ?? 0,
        outputTokens: u.output_tokens ?? 0,
        cacheReadTokens: u.cache_read_input_tokens ?? 0,
        cacheWriteTokens: u.cache_creation_input_tokens ?? 0,
      };
      const id = typeof msg.id === "string" ? msg.id : `anon-${++anon}`;
      if (seen?.has(id) && !usages.has(id)) continue;
      const model = typeof msg.model === "string" ? msg.model : "unknown";
      const sidechain = Boolean(o.isSidechain);
      usages.set(id, { model, ts, sidechain, usage });
      if (!sidechain && ts >= lastMainTs) {
        lastMainTs = ts;
        lastMainContext = usage.inputTokens + (usage.cacheReadTokens ?? 0) + (usage.cacheWriteTokens ?? 0);
      }
    }
  }

  const unpriced = new Set<string>();
  for (const { model, ts, usage } of usages.values()) {
    if (sinceMs !== undefined && ts && Date.parse(ts) < sinceMs) continue;
    const total = usage.inputTokens + usage.outputTokens + (usage.cacheReadTokens ?? 0) + (usage.cacheWriteTokens ?? 0);
    if (total === 0) continue; // synthetic/no-op entries
    s.responses += 1;
    const cost = costUSD(model, usage);
    if (!resolveRate(model)) unpriced.add(model);
    const m = (s.byModel[model] ??= { costUsd: 0, input: 0, output: 0, cacheRead: 0, cacheWrite: 0 });
    m.costUsd += cost;
    m.input += usage.inputTokens;
    m.output += usage.outputTokens;
    m.cacheRead += usage.cacheReadTokens ?? 0;
    m.cacheWrite += usage.cacheWriteTokens ?? 0;
    const day = localDay(ts);
    s.byDay[day] = (s.byDay[day] ?? 0) + cost;
    s.costUsd += cost;
  }
  s.contextTokens = lastMainContext;
  s.unpricedModels = [...unpriced];
  if (seen) for (const id of usages.keys()) seen.add(id);
  return s;
}

/** Fold several summaries of the same session (main transcript + subagents) into one. */
export function mergeSummaries(parts: TranscriptSummary[]): TranscriptSummary {
  const [first, ...rest] = parts;
  const out: TranscriptSummary = structuredClone(first);
  for (const p of rest) {
    out.sessionId ||= p.sessionId;
    out.cwd ||= p.cwd;
    out.gitBranch ||= p.gitBranch;
    out.firstPrompt ||= p.firstPrompt;
    if (p.startedAt && (!out.startedAt || p.startedAt < out.startedAt)) out.startedAt = p.startedAt;
    if (p.lastAt > out.lastAt) out.lastAt = p.lastAt;
    out.prompts += p.prompts;
    out.responses += p.responses;
    out.costUsd += p.costUsd;
    for (const [m, v] of Object.entries(p.byModel)) {
      const t = (out.byModel[m] ??= { costUsd: 0, input: 0, output: 0, cacheRead: 0, cacheWrite: 0 });
      t.costUsd += v.costUsd;
      t.input += v.input;
      t.output += v.output;
      t.cacheRead += v.cacheRead;
      t.cacheWrite += v.cacheWrite;
    }
    for (const [d, v] of Object.entries(p.byDay)) out.byDay[d] = (out.byDay[d] ?? 0) + v;
    out.unpricedModels = [...new Set([...out.unpricedModels, ...p.unpricedModels])];
  }
  return out;
}
