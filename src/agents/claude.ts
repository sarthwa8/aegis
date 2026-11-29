// Claude Code sessions, read from ~/.claude/projects/<project>/<session>.jsonl.
// Cost comes from the shared transcript pricer; this adds what the agent did:
// edits (for blame), commands and its last words (for handoffs).

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { localDay, summarizeTranscript } from "../claudecode/transcript.js";
import { costUSD } from "../cost/pricing.js";
import { addedLines, type AgentEdit, type AgentSessionInfo } from "./types.js";
import { shellFileWrites } from "./shellWrites.js";

export function claudeDir(): string {
  return process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), ".claude");
}

function promptText(content: unknown): string | undefined {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return undefined;
  if (content.some((b) => (b as { type?: string })?.type === "tool_result")) return undefined;
  const t = content
    .filter((b) => (b as { type?: string })?.type === "text")
    .map((b) => (b as { text?: string }).text ?? "")
    .join("\n");
  return t || undefined;
}

const isRealPrompt = (t: string) => t.trim().length > 0 && !t.trimStart().startsWith("<") && !t.startsWith("Caveat:");

export function parseClaudeSession(text: string, file = ""): AgentSessionInfo {
  const s = summarizeTranscript(text);
  const edits: AgentEdit[] = [];
  const commands: string[] = [];
  let lastPrompt = "";
  let lastAgentText = "";
  const tokensByDay: Record<string, number> = {};
  const tokensByHour: Record<string, number> = {};
  const costByHour: Record<string, number> = {};
  const seen = new Set<string>();

  for (const line of text.split("\n")) {
    if (!line.includes('"type":"assistant"') && !line.includes('"type":"user"')) continue;
    let o: Record<string, unknown>;
    try {
      o = JSON.parse(line);
    } catch {
      continue;
    }
    if (o.isSidechain) continue;
    const ts = typeof o.timestamp === "string" ? o.timestamp : "";
    const msg = o.message as Record<string, unknown> | undefined;
    if (!msg) continue;
    if (o.type === "user" && !o.isMeta) {
      const p = promptText(msg.content);
      if (p && isRealPrompt(p)) lastPrompt = p.trim();
      continue;
    }
    if (o.type !== "assistant") continue;
    const u = msg.usage as Record<string, number> | undefined;
    const id = typeof msg.id === "string" ? msg.id : "";
    if (u && id && !seen.has(id)) {
      seen.add(id);
      const n = (u.input_tokens ?? 0) + (u.output_tokens ?? 0) + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0);
      const day = localDay(ts);
      tokensByDay[day] = (tokensByDay[day] ?? 0) + n;
      const hour = ts.slice(0, 13);
      tokensByHour[hour] = (tokensByHour[hour] ?? 0) + n;
      costByHour[hour] =
        (costByHour[hour] ?? 0) +
        costUSD(String(msg.model ?? ""), {
          inputTokens: u.input_tokens ?? 0,
          outputTokens: u.output_tokens ?? 0,
          cacheReadTokens: u.cache_read_input_tokens ?? 0,
          cacheWriteTokens: u.cache_creation_input_tokens ?? 0,
        });
    }
    for (const b of (msg.content ?? []) as Record<string, unknown>[]) {
      if (b?.type === "text" && typeof b.text === "string" && b.text.trim()) lastAgentText = b.text.trim();
      if (b?.type !== "tool_use") continue;
      const input = (b.input ?? {}) as Record<string, unknown>;
      const fp = typeof input.file_path === "string" ? input.file_path : undefined;
      if (b.name === "Bash" && typeof input.command === "string") {
        commands.push(input.command);
        // Each record carries the shell's directory at that moment, so a `cd` from an earlier call is already applied.
        const dir = typeof o.cwd === "string" && o.cwd ? o.cwd : s.cwd;
        if (dir) for (const w of shellFileWrites(input.command, dir)) edits.push({ file: w.file, added: w.added, ts, prompt: lastPrompt });
      }
      if (!fp) continue;
      if (b.name === "Write" && typeof input.content === "string") {
        edits.push({ file: fp, added: input.content.split("\n"), ts, prompt: lastPrompt });
      } else if (b.name === "Edit" && typeof input.new_string === "string") {
        edits.push({ file: fp, added: addedLines(String(input.old_string ?? ""), input.new_string), ts, prompt: lastPrompt });
      } else if (b.name === "MultiEdit" && Array.isArray(input.edits)) {
        const added = (input.edits as Record<string, unknown>[]).flatMap((e) =>
          addedLines(String(e.old_string ?? ""), String(e.new_string ?? "")),
        );
        edits.push({ file: fp, added, ts, prompt: lastPrompt });
      }
    }
  }

  const models = Object.entries(s.byModel).sort((a, b) => b[1].costUsd - a[1].costUsd);
  const tokens = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };
  for (const [, m] of models) {
    tokens.input += m.input;
    tokens.output += m.output;
    tokens.cacheRead += m.cacheRead;
    tokens.cacheWrite += m.cacheWrite;
  }
  return {
    agent: "claude-code",
    id: s.sessionId || path.basename(file, ".jsonl"),
    file,
    cwd: s.cwd,
    firstPrompt: s.firstPrompt,
    lastPrompt,
    startedAt: s.startedAt,
    lastAt: s.lastAt,
    prompts: s.prompts,
    model: models[0]?.[0] ?? "",
    tokens,
    costUsd: s.costUsd,
    tokensByDay,
    costByDay: s.byDay,
    tokensByHour,
    costByHour,
    edits,
    commands,
    lastAgentText,
  };
}

/** Main transcripts (not subagent files) modified since `sinceMs`. */
export function claudeSessionFiles(sinceMs: number): string[] {
  const root = path.join(claudeDir(), "projects");
  const out: string[] = [];
  let projects: string[];
  try {
    projects = fs.readdirSync(root);
  } catch {
    return out;
  }
  for (const p of projects) {
    let files: string[];
    try {
      files = fs.readdirSync(path.join(root, p));
    } catch {
      continue;
    }
    for (const f of files) {
      if (!f.endsWith(".jsonl")) continue;
      const full = path.join(root, p, f);
      try {
        if (fs.statSync(full).mtimeMs >= sinceMs) out.push(full);
      } catch {
        // vanished
      }
    }
  }
  return out;
}
