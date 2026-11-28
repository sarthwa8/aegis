// What a session actually did: files changed and read, commands run, the
// latest thing the agent said, and how big the context has grown. Pure — the
// session feeds it, handoffs and the status line read it.

import type { TokenUsage } from "../cost/pricing.js";

const WRITE_TOOLS = new Set(["Edit", "Write", "MultiEdit", "NotebookEdit"]);
const READ_TOOLS = new Set(["Read", "NotebookRead"]);

export interface ActivitySnapshot {
  filesChanged: string[];
  filesRead: string[];
  commands: string[];
  toolCounts: Record<string, number>;
  lastAgentText: string;
  /** Tokens the model read on the most recent request (input + cache). */
  contextTokens: number;
}

export class ActivityTracker {
  private changed = new Set<string>();
  private read = new Set<string>();
  private commands: string[] = [];
  private toolCounts: Record<string, number> = {};
  private pending = new Map<string, { name: string; input: Record<string, unknown> }>();
  private lastText = "";
  private context = 0;

  /** A tool call was requested. It counts once it is not denied. */
  recordToolUse(id: string, name: string, input: Record<string, unknown>): void {
    this.pending.set(id, { name, input });
    this.apply(name, input);
  }

  /** The user (or the budget) denied a tool call: undo what it would have counted. */
  recordDenied(id: string): void {
    const call = this.pending.get(id);
    if (!call) return;
    this.pending.delete(id);
    this.toolCounts[call.name] = Math.max(0, (this.toolCounts[call.name] ?? 1) - 1);
    if (!this.toolCounts[call.name]) delete this.toolCounts[call.name];
    const file = filePath(call.input);
    if (file && WRITE_TOOLS.has(call.name)) this.changed.delete(file);
    if (call.name === "Bash" && typeof call.input.command === "string") {
      const i = this.commands.lastIndexOf(call.input.command);
      if (i >= 0) this.commands.splice(i, 1);
    }
  }

  recordText(text: string): void {
    if (text.trim()) this.lastText = text.trim();
  }

  recordUsage(u: TokenUsage): void {
    this.context = u.inputTokens + (u.cacheReadTokens ?? 0) + (u.cacheWriteTokens ?? 0);
  }

  snapshot(): ActivitySnapshot {
    return {
      filesChanged: [...this.changed],
      filesRead: [...this.read].filter((f) => !this.changed.has(f)),
      commands: [...this.commands],
      toolCounts: { ...this.toolCounts },
      lastAgentText: this.lastText,
      contextTokens: this.context,
    };
  }

  private apply(name: string, input: Record<string, unknown>): void {
    this.toolCounts[name] = (this.toolCounts[name] ?? 0) + 1;
    const file = filePath(input);
    if (file && WRITE_TOOLS.has(name)) this.changed.add(file);
    else if (file && READ_TOOLS.has(name)) this.read.add(file);
    if (name === "Bash" && typeof input.command === "string") this.commands.push(input.command);
  }
}

function filePath(input: Record<string, unknown>): string | undefined {
  const p = input.file_path ?? input.notebook_path;
  return typeof p === "string" ? p : undefined;
}
