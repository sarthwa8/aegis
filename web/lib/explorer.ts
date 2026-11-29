// Spend Explorer core: turn dropped files (an Penny ledger, or Claude Code
// transcripts) into per-session spend, then roll it up. Pure and synchronous
// except for ledger chain verification. Nothing here touches the network.

import { costUSD, resolveRate, BUILTIN_PRICING } from "./shared/cost/pricing";
import { localDay, mergeSummaries, summarizeTranscript, type TranscriptSummary } from "./shared/claudecode/transcript";
import { verifyChain, type ChainVerification } from "./hashchain";

export type Source = "penny" | "claude-code";

export interface Tokens {
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
}

export interface SessionSpend {
  id: string;
  source: Source;
  project: string;
  firstPrompt: string;
  branch: string;
  lastAt: string;
  turns: number;
  costUsd: number;
  byModel: Record<string, Tokens & { costUsd: number }>;
  byDay: Record<string, number>;
}

export interface LedgerCheck {
  file: string;
  records: number;
  chain: ChainVerification;
}

export interface Dataset {
  sessions: SessionSpend[];
  ledgers: LedgerCheck[];
  skippedFiles: string[];
}

export interface InputFile {
  name: string;
  text: string;
}

interface LedgerRecord {
  ts: string;
  projectDir: string;
  sessionId: string;
  model: string;
  usage: Tokens;
  costUsd: number;
  prevHash?: string;
  hash?: string;
}

function firstJson(text: string): Record<string, unknown> | undefined {
  for (const line of text.split("\n", 50)) {
    if (!line.trim()) continue;
    try {
      return JSON.parse(line);
    } catch {
      // keep looking
    }
  }
  return undefined;
}

export function detect(text: string): Source | undefined {
  const o = firstJson(text);
  if (!o) return undefined;
  if ("costUsd" in o && "sessionId" in o && "usage" in o) return "penny";
  if (text.includes('"type":"assistant"') || text.includes('"type":"user"') || "sessionId" in o) return "claude-code";
  return undefined;
}

function parseLedger(text: string): LedgerRecord[] {
  const out: LedgerRecord[] = [];
  for (const line of text.split("\n")) {
    if (!line.trim()) continue;
    try {
      const r = JSON.parse(line) as LedgerRecord;
      if (typeof r.costUsd === "number" && r.usage && typeof r.sessionId === "string") out.push(r);
    } catch {
      // torn line; the CLI's `penny gc` repairs these
    }
  }
  return out;
}

function ledgerSessions(records: LedgerRecord[]): SessionSpend[] {
  const map = new Map<string, SessionSpend>();
  for (const r of records) {
    const s =
      map.get(r.sessionId) ??
      ({ id: r.sessionId, source: "penny", project: r.projectDir, firstPrompt: "", branch: "", lastAt: r.ts, turns: 0, costUsd: 0, byModel: {}, byDay: {} } as SessionSpend);
    s.turns += 1;
    s.costUsd += r.costUsd;
    if (r.ts > s.lastAt) s.lastAt = r.ts;
    const m = (s.byModel[r.model] ??= { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, costUsd: 0 });
    m.input += r.usage.input;
    m.output += r.usage.output;
    m.cacheRead += r.usage.cacheRead;
    m.cacheWrite += r.usage.cacheWrite;
    m.costUsd += r.costUsd;
    const day = localDay(r.ts);
    s.byDay[day] = (s.byDay[day] ?? 0) + r.costUsd;
    map.set(r.sessionId, s);
  }
  return [...map.values()];
}

function fromTranscript(t: TranscriptSummary, fallbackId: string): SessionSpend {
  const byModel: SessionSpend["byModel"] = {};
  for (const [m, v] of Object.entries(t.byModel)) {
    byModel[m] = { input: v.input, output: v.output, cacheRead: v.cacheRead, cacheWrite: v.cacheWrite, costUsd: v.costUsd };
  }
  return {
    id: t.sessionId || fallbackId,
    source: "claude-code",
    project: t.cwd,
    firstPrompt: t.firstPrompt,
    branch: t.gitBranch,
    lastAt: t.lastAt,
    turns: t.prompts,
    costUsd: t.costUsd,
    byModel,
    byDay: t.byDay,
  };
}

export async function buildDataset(files: InputFile[]): Promise<Dataset> {
  const sessions: SessionSpend[] = [];
  const ledgers: LedgerCheck[] = [];
  const skippedFiles: string[] = [];
  const seen = new Set<string>();
  const transcripts = new Map<string, TranscriptSummary[]>();

  // Main Claude Code transcripts first, so subagent files fold into their parent session.
  const ordered = [...files].sort((a, b) => Number(a.name.includes("subagents")) - Number(b.name.includes("subagents")));
  for (const f of ordered) {
    const kind = detect(f.text);
    if (kind === "penny") {
      const records = parseLedger(f.text);
      ledgers.push({ file: f.name, records: records.length, chain: await verifyChain(records) });
      sessions.push(...ledgerSessions(records));
    } else if (kind === "claude-code") {
      const t = summarizeTranscript(f.text, { seen });
      if (t.costUsd === 0 && t.responses === 0) continue;
      const key = t.sessionId || f.name;
      transcripts.set(key, [...(transcripts.get(key) ?? []), t]);
    } else {
      skippedFiles.push(f.name);
    }
  }
  for (const [key, parts] of transcripts) sessions.push(fromTranscript(mergeSummaries(parts), key));
  return { sessions: sessions.filter((s) => s.costUsd > 0), ledgers, skippedFiles };
}

export interface Rollup {
  totalUsd: number;
  sessions: number;
  days: { day: string; costUsd: number }[];
  byProject: { key: string; costUsd: number; sessions: number }[];
  byModel: { key: string; costUsd: number; tokens: Tokens }[];
  bySource: Record<Source, number>;
  top: SessionSpend[];
  cacheShare: number;
  whatIf: { model: string; costUsd: number }[];
}

export function rollup(sessions: SessionSpend[]): Rollup {
  const days = new Map<string, number>();
  const projects = new Map<string, { costUsd: number; sessions: number }>();
  const models = new Map<string, { costUsd: number; tokens: Tokens }>();
  const bySource: Record<Source, number> = { penny: 0, "claude-code": 0 };
  let total = 0;
  let inputSide = 0;
  let cacheRead = 0;

  for (const s of sessions) {
    total += s.costUsd;
    bySource[s.source] += s.costUsd;
    for (const [d, v] of Object.entries(s.byDay)) days.set(d, (days.get(d) ?? 0) + v);
    const p = projects.get(s.project || "(unknown)") ?? { costUsd: 0, sessions: 0 };
    p.costUsd += s.costUsd;
    p.sessions += 1;
    projects.set(s.project || "(unknown)", p);
    for (const [m, v] of Object.entries(s.byModel)) {
      const t = models.get(m) ?? { costUsd: 0, tokens: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 } };
      t.costUsd += v.costUsd;
      t.tokens.input += v.input;
      t.tokens.output += v.output;
      t.tokens.cacheRead += v.cacheRead;
      t.tokens.cacheWrite += v.cacheWrite;
      models.set(m, t);
      inputSide += v.input + v.cacheRead + v.cacheWrite;
      cacheRead += v.cacheRead;
    }
  }

  // What the same tokens would have cost on each model with a known price.
  const allTokens = [...models.values()].map((m) => m.tokens);
  const whatIf = Object.keys(BUILTIN_PRICING)
    .filter((m) => !/-4-|mythos|fable-5$/.test(m))
    .map((model) => ({
      model,
      costUsd: allTokens.reduce(
        (sum, t) => sum + costUSD(model, { inputTokens: t.input, outputTokens: t.output, cacheReadTokens: t.cacheRead, cacheWriteTokens: t.cacheWrite }),
        0,
      ),
    }))
    .sort((a, b) => a.costUsd - b.costUsd);

  const desc = <T extends { costUsd: number }>(a: T[]) => a.sort((x, y) => y.costUsd - x.costUsd);
  return {
    totalUsd: total,
    sessions: sessions.length,
    days: [...days].map(([day, costUsd]) => ({ day, costUsd })).sort((a, b) => a.day.localeCompare(b.day)),
    byProject: desc([...projects].map(([key, v]) => ({ key, ...v }))),
    byModel: desc([...models].map(([key, v]) => ({ key, ...v }))),
    bySource,
    top: desc([...sessions]).slice(0, 8),
    cacheShare: inputSide ? cacheRead / inputSide : 0,
    whatIf,
  };
}

export function isPriced(model: string): boolean {
  return Boolean(resolveRate(model));
}

/** Every calendar day between the first and last day with spend, zero-filled. */
export function continuousDays(days: { day: string; costUsd: number }[]): { day: string; costUsd: number }[] {
  if (days.length === 0) return [];
  const byDay = new Map(days.map((d) => [d.day, d.costUsd]));
  const out: { day: string; costUsd: number }[] = [];
  const cur = new Date(`${days[0].day}T12:00:00`);
  const end = new Date(`${days[days.length - 1].day}T12:00:00`);
  while (cur <= end && out.length < 400) {
    const key = localDay(cur.toISOString());
    out.push({ day: key, costUsd: byDay.get(key) ?? 0 });
    cur.setDate(cur.getDate() + 1);
  }
  return out;
}
