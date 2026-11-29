// One shape for a session from any supported coding agent, so usage, blame and
// handoffs work the same whichever agent did the work.

export type AgentId = "claude-code" | "codex";

export const AGENT_LABEL: Record<AgentId, string> = {
  "claude-code": "Claude Code",
  codex: "Codex",
};

export interface AgentEdit {
  file: string;
  /** Lines this edit introduced (not present before it). */
  added: string[];
  ts: string;
  /** The user's prompt that led to this edit. */
  prompt: string;
}

export interface LimitWindow {
  usedPercent: number;
  windowMinutes?: number;
  /** Epoch seconds. */
  resetsAt?: number;
}

export interface LimitSnapshot {
  at: string;
  plan?: string;
  primary?: LimitWindow;
  secondary?: LimitWindow;
}

export interface Tokens {
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
}

export interface AgentSessionInfo {
  agent: AgentId;
  id: string;
  file: string;
  cwd: string;
  firstPrompt: string;
  lastPrompt: string;
  startedAt: string;
  lastAt: string;
  prompts: number;
  model: string;
  tokens: Tokens;
  /** Undefined when the agent's models have no known price. */
  costUsd?: number;
  /** Tokens (input-side + output) per local day. */
  tokensByDay: Record<string, number>;
  costByDay: Record<string, number>;
  /** Tokens and cost per UTC hour ("2026-11-28T21"), for rolling windows. */
  tokensByHour: Record<string, number>;
  costByHour: Record<string, number>;
  edits: AgentEdit[];
  commands: string[];
  lastAgentText: string;
  limits?: LimitSnapshot;
}

export function totalTokens(t: Tokens): number {
  return t.input + t.output + t.cacheRead + t.cacheWrite;
}

/** Lines in `after` that weren't in `before` (multiset difference, order kept). */
export function addedLines(before: string, after: string): string[] {
  const pool = new Map<string, number>();
  for (const l of before.split("\n")) pool.set(l, (pool.get(l) ?? 0) + 1);
  const out: string[] = [];
  for (const l of after.split("\n")) {
    const n = pool.get(l) ?? 0;
    if (n > 0) pool.set(l, n - 1);
    else out.push(l);
  }
  return out;
}
