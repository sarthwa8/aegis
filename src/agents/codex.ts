// Codex sessions, read from $CODEX_HOME/sessions/YYYY/MM/DD/rollout-*.jsonl.
// Each line is {timestamp, type, payload}. Format per openai/codex
// codex-rs/protocol (RolloutItem, EventMsg::TokenCount, RateLimitSnapshot).
// token_count events carry cumulative token usage AND the plan's rate-limit
// windows, which is where Penny's "how close am I to my limit" comes from.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { localDay } from "../claudecode/transcript.js";
import type { AgentEdit, AgentSessionInfo, LimitSnapshot, LimitWindow } from "./types.js";
import { shellFileWrites } from "./shellWrites.js";

export function codexHome(): string {
  return process.env.CODEX_HOME || path.join(os.homedir(), ".codex");
}

function window(w: unknown): LimitWindow | undefined {
  if (!w || typeof w !== "object") return undefined;
  const o = w as Record<string, unknown>;
  if (typeof o.used_percent !== "number") return undefined;
  return {
    usedPercent: o.used_percent,
    windowMinutes: typeof o.window_minutes === "number" ? o.window_minutes : undefined,
    resetsAt: typeof o.resets_at === "number" ? o.resets_at : undefined,
  };
}

/** Parse an apply_patch body into per-file added lines. */
export function patchEdits(patch: string, cwd: string, ts: string, prompt: string): AgentEdit[] {
  const edits: AgentEdit[] = [];
  let cur: AgentEdit | undefined;
  for (const line of patch.split("\n")) {
    const m = /^\*\*\* (?:Add|Update) File: (.+)$/.exec(line);
    if (m) {
      const f = m[1].trim();
      cur = { file: path.isAbsolute(f) ? f : path.join(cwd, f), added: [], ts, prompt };
      edits.push(cur);
      continue;
    }
    if (/^\*\*\* (Delete File|End Patch|Move to)/.test(line)) {
      if (!line.startsWith("*** Move to")) cur = undefined;
      continue;
    }
    if (cur && line.startsWith("+")) cur.added.push(line.slice(1));
  }
  return edits.filter((e) => e.added.length > 0);
}

export function parseCodexSession(text: string, file = ""): AgentSessionInfo {
  const s: AgentSessionInfo = {
    agent: "codex",
    id: path.basename(file, ".jsonl").replace(/^rollout-/, ""),
    file,
    cwd: "",
    firstPrompt: "",
    lastPrompt: "",
    startedAt: "",
    lastAt: "",
    prompts: 0,
    model: "",
    tokens: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
    tokensByDay: {},
    costByDay: {},
    tokensByHour: {},
    costByHour: {},
    edits: [],
    commands: [],
    lastAgentText: "",
  };
  let lastTotal = 0;

  for (const line of text.split("\n")) {
    if (!line.trim()) continue;
    let o: { timestamp?: string; type?: string; payload?: Record<string, unknown> };
    try {
      o = JSON.parse(line);
    } catch {
      continue;
    }
    const ts = o.timestamp ?? "";
    const p = o.payload ?? {};
    if (ts) {
      if (!s.startedAt || ts < s.startedAt) s.startedAt = ts;
      if (ts > s.lastAt) s.lastAt = ts;
    }
    if (o.type === "session_meta") {
      if (typeof p.cwd === "string") s.cwd = p.cwd;
      if (typeof p.id === "string") s.id = p.id;
    } else if (o.type === "turn_context") {
      if (typeof p.model === "string") s.model = p.model;
      if (!s.cwd && typeof p.cwd === "string") s.cwd = p.cwd;
    } else if (o.type === "event_msg") {
      if (p.type === "user_message" && typeof p.message === "string" && p.message.trim()) {
        s.prompts += 1;
        s.lastPrompt = p.message.trim();
        if (!s.firstPrompt) s.firstPrompt = s.lastPrompt;
      } else if (p.type === "agent_message" && typeof p.message === "string" && p.message.trim()) {
        s.lastAgentText = p.message.trim();
      } else if (p.type === "token_count") {
        const info = p.info as Record<string, Record<string, number>> | null | undefined;
        const total = info?.total_token_usage;
        if (total) {
          const cached = total.cached_input_tokens ?? 0;
          s.tokens = {
            input: Math.max(0, (total.input_tokens ?? 0) - cached),
            output: total.output_tokens ?? 0,
            cacheRead: cached,
            cacheWrite: total.cache_write_input_tokens ?? 0,
          };
          const sum = (total.input_tokens ?? 0) + (total.output_tokens ?? 0);
          const day = localDay(ts);
          s.tokensByDay[day] = (s.tokensByDay[day] ?? 0) + Math.max(0, sum - lastTotal);
          s.tokensByHour[ts.slice(0, 13)] = (s.tokensByHour[ts.slice(0, 13)] ?? 0) + Math.max(0, sum - lastTotal);
          lastTotal = sum;
        }
        const rl = p.rate_limits as Record<string, unknown> | null | undefined;
        if (rl) {
          const snap: LimitSnapshot = { at: ts, primary: window(rl.primary), secondary: window(rl.secondary) };
          if (typeof rl.plan_type === "string") snap.plan = rl.plan_type;
          if (snap.primary || snap.secondary) s.limits = snap;
        }
      }
    } else if (o.type === "response_item") {
      const name = p.name;
      if ((p.type === "custom_tool_call" || p.type === "function_call") && name === "apply_patch") {
        const body = typeof p.input === "string" ? p.input : typeof p.arguments === "string" ? safeField(p.arguments, "input") : "";
        s.edits.push(...patchEdits(body, s.cwd, ts, s.lastPrompt));
      } else if (p.type === "function_call" && (name === "shell" || name === "exec_command") && typeof p.arguments === "string") {
        const args = safeJson(p.arguments);
        const cmd = Array.isArray(args?.command) ? (args.command as string[]).join(" ") : typeof args?.cmd === "string" ? args.cmd : undefined;
        if (cmd) {
          const c = cmd.replace(/^bash -lc /, "");
          s.commands.push(c);
          const workdir = typeof args?.workdir === "string" ? args.workdir : s.cwd;
          if (workdir) for (const w of shellFileWrites(c, workdir)) s.edits.push({ file: w.file, added: w.added, ts, prompt: s.lastPrompt });
        }
      }
    }
  }
  return s;
}

function safeJson(s: string): Record<string, unknown> | undefined {
  try {
    return JSON.parse(s);
  } catch {
    return undefined;
  }
}

function safeField(s: string, key: string): string {
  const v = safeJson(s)?.[key];
  return typeof v === "string" ? v : "";
}

export function codexSessionFiles(sinceMs: number): string[] {
  const out: string[] = [];
  const walk = (dir: string, depth: number) => {
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      const p = path.join(dir, e.name);
      if (e.isDirectory() && depth < 4) walk(p, depth + 1);
      else if (e.isFile() && e.name.endsWith(".jsonl")) {
        try {
          if (fs.statSync(p).mtimeMs >= sinceMs) out.push(p);
        } catch {
          // vanished
        }
      }
    }
  };
  walk(path.join(codexHome(), "sessions"), 0);
  return out;
}
