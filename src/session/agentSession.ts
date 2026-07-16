// AgentSession: the core wrapper around the Agent SDK's query().
//
// Holds one long-lived query() whose prompt is an InputQueue (streaming input),
// so context stays hot and canUseTool works interactively. Translates raw SDK
// messages into normalized AppEvents (the only UI-facing surface) and drives the
// cost meter + budget governor. On a fatal generator error it rebuilds the query
// with `resume`, so a crash never loses the conversation.

import { EventEmitter } from "node:events";
import { query, type Query, type Options, type SDKMessage } from "@anthropic-ai/claude-agent-sdk";
import type { AppEvent } from "./events.js";
import { InputQueue } from "./inputQueue.js";
import { createCanUseTool } from "./permissions.js";
import { CostMeter } from "../cost/meter.js";
import { BudgetGovernor, type BudgetAction } from "../cost/budget.js";
import type { TokenUsage } from "../cost/pricing.js";
import type { LedgerRecord } from "../cost/ledger.js";

export interface AgentSessionOptions {
  model: string;
  cwd: string;
  budgetUsd?: number;
  carriedOverUsd?: number;
  resumeSessionId?: string;
  settingSources?: ("user" | "project" | "local")[];
  /** Sink for a per-turn ledger record. */
  onLedgerRecord?: (rec: LedgerRecord) => void;
  /** Raw SDK message tap for --debug-json. */
  onRawMessage?: (msg: SDKMessage) => void;
}

export class AgentSession extends EventEmitter {
  private q: Query | null = null;
  private queue = new InputQueue();
  private meter: CostMeter;
  private governor?: BudgetGovernor;
  private opts: AgentSessionOptions;
  private sessionId?: string;
  private disposed = false;
  private turnInFlight = false;
  private firstPrompt = "";

  constructor(opts: AgentSessionOptions) {
    super();
    this.opts = opts;
    this.meter = new CostMeter(opts.model, opts.carriedOverUsd ?? 0);
    if (opts.budgetUsd) this.governor = new BudgetGovernor(opts.budgetUsd);
    this.sessionId = opts.resumeSessionId;
  }

  /** Subscribe to normalized events. */
  onEvent(handler: (e: AppEvent) => void): void {
    this.on("event", handler);
  }

  private emit_(e: AppEvent): void {
    this.emit("event", e);
  }

  start(): void {
    this.spawnQuery();
  }

  /** Send a user turn. */
  send(text: string): void {
    if (!this.firstPrompt) this.firstPrompt = text;
    this.queue.pushText(text);
  }

  firstUserPrompt(): string {
    return this.firstPrompt;
  }

  /** True while a turn is running — used by crash-safety to decide whether to mark interrupted. */
  isBusy(): boolean {
    return this.turnInFlight;
  }

  async interrupt(): Promise<void> {
    try {
      await this.q?.interrupt();
    } catch {
      // interrupt races turn completion; ignore
    }
  }

  async setModel(model: string): Promise<void> {
    this.opts.model = model;
    this.meter.setModel(model);
    await this.q?.setModel(model);
  }

  meterSnapshot() {
    return this.meter.snapshot();
  }

  liveCostUsd(): number {
    return this.meter.liveSessionCostUsd();
  }

  budgetStatus() {
    return this.governor?.status(this.meter.liveSessionCostUsd());
  }

  setBudget(limitUsd: number): void {
    if (this.governor) {
      this.governor.setLimit(limitUsd, this.meter.liveSessionCostUsd());
    } else {
      this.governor = new BudgetGovernor(limitUsd);
    }
  }

  isHalted(): boolean {
    return this.governor?.toolsBlocked ?? false;
  }

  currentSessionId(): string | undefined {
    return this.sessionId;
  }

  async dispose(): Promise<void> {
    this.disposed = true;
    this.queue.end();
    try {
      await this.q?.interrupt();
    } catch {
      // ignore
    }
  }

  private buildOptions(): Options {
    const canUseTool = createCanUseTool({
      emit: (e) => this.emit_(e),
      isHalted: () => this.isHalted(),
    });
    const options: Options = {
      model: this.opts.model,
      cwd: this.opts.cwd,
      canUseTool,
      includePartialMessages: true,
      settingSources: this.opts.settingSources ?? [],
      systemPrompt: { type: "preset", preset: "claude_code" },
      stderr: () => {}, // swallow engine stderr so it can't corrupt Ink output
    };
    if (this.sessionId) options.resume = this.sessionId;
    // A hard backstop below the graceful governor: interrupt + wrap-up fire
    // first; this catches a runaway wrap-up turn.
    if (this.opts.budgetUsd) options.maxBudgetUsd = this.opts.budgetUsd * 1.3;
    return options;
  }

  private spawnQuery(): void {
    const q = query({ prompt: this.queue, options: this.buildOptions() });
    this.q = q;
    void this.consume(q);
  }

  private async consume(q: Query): Promise<void> {
    try {
      for await (const msg of q) {
        this.opts.onRawMessage?.(msg);
        this.handleMessage(msg);
      }
    } catch (err) {
      if (this.disposed) return;
      const message = err instanceof Error ? err.message : String(err);
      this.emit_({ type: "notice", text: `Agent stream error: ${message}. Reconnecting…`, level: "warn" });
      // Crash recovery: rebuild the query against the same session. The meter
      // rebases so the new query's cumulative cost figures add onto prior spend.
      if (this.sessionId) {
        this.meter.rebaseQuery();
        this.spawnQuery();
      } else {
        this.emit_({ type: "session-error", message });
      }
    }
  }

  private handleMessage(msg: SDKMessage): void {
    switch (msg.type) {
      case "system":
        this.handleSystem(msg);
        break;
      case "assistant":
        this.handleAssistant(msg);
        break;
      case "stream_event":
        this.handleStreamEvent(msg);
        break;
      case "result":
        this.handleResult(msg);
        break;
      default:
        // Many informational message types exist; ignore the ones we don't render.
        break;
    }
  }

  private handleSystem(msg: Extract<SDKMessage, { type: "system" }>): void {
    // The 'system' arm of SDKMessage is itself a union (init, status,
    // permission_denied, …). Read via a widened shape so narrowing quirks in
    // the large union can't break the build.
    const m = msg as { subtype?: string; session_id?: string; model?: string; tools?: string[]; status?: string };
    if (m.subtype === "init") {
      this.sessionId = m.session_id ?? this.sessionId;
      this.turnInFlight = true;
      this.emit_({
        type: "session-init",
        sessionId: m.session_id ?? "",
        model: m.model ?? this.opts.model,
        tools: m.tools ?? [],
      });
    } else if (m.subtype === "status" && m.status) {
      this.emit_({ type: "status", text: m.status });
    }
  }

  private handleAssistant(msg: Extract<SDKMessage, { type: "assistant" }>): void {
    this.turnInFlight = true;
    const content = (msg.message?.content ?? []) as unknown[];
    for (const block of content) {
      const b = block as { type?: string; text?: string; name?: string; id?: string; input?: unknown };
      if (b.type === "text" && b.text) {
        this.emit_({ type: "assistant-text", text: b.text });
      } else if (b.type === "thinking") {
        const t = (block as { thinking?: string }).thinking;
        if (t) this.emit_({ type: "thinking", text: t });
      } else if (b.type === "tool_use") {
        this.emit_({
          type: "tool-start",
          toolName: b.name ?? "tool",
          summary: summarizeToolInput(b.name ?? "", b.input),
          toolUseId: b.id ?? "",
        });
      }
    }
    const usage = extractUsage(msg.message?.usage);
    if (usage) {
      this.meter.addUsage(usage);
      this.emit_({ type: "usage", usage });
      this.checkBudgetMidTurn();
    }
  }

  private handleStreamEvent(msg: Extract<SDKMessage, { type: "stream_event" }>): void {
    const ev = msg.event as { type?: string; delta?: { type?: string; text?: string } };
    if (ev.type === "content_block_delta" && ev.delta?.type === "text_delta" && ev.delta.text) {
      this.emit_({ type: "text-delta", text: ev.delta.text });
    }
  }

  private handleResult(msg: Extract<SDKMessage, { type: "result" }>): void {
    const usage = extractUsage(msg.usage);
    const reported = typeof msg.total_cost_usd === "number" ? msg.total_cost_usd : undefined;
    const turnCostUsd = this.meter.completeTurn(reported);
    this.turnInFlight = false;

    // Ledger: one record per completed turn.
    if (this.opts.onLedgerRecord && this.sessionId) {
      const snap = this.meter.snapshot();
      this.opts.onLedgerRecord({
        ts: new Date().toISOString(),
        projectDir: this.opts.cwd,
        sessionId: this.sessionId,
        model: this.opts.model,
        usage: {
          input: usage?.inputTokens ?? 0,
          output: usage?.outputTokens ?? 0,
          cacheRead: usage?.cacheReadTokens ?? 0,
          cacheWrite: usage?.cacheWriteTokens ?? 0,
        },
        costUsd: reported ?? snap.turnCostUsd,
      });
    }

    this.emit_({
      type: "turn-complete",
      turnCostUsd,
      reportedCostUsd: reported,
      usage,
      isError: msg.is_error ?? false,
      subtype: msg.subtype,
    });

    // A wrap-up turn just ended → halt.
    if (this.governor) {
      const actions = this.governor.onTurnComplete();
      this.applyBudgetActions(actions);
    }
    this.emit_({ type: "session-idle" });
  }

  private checkBudgetMidTurn(): void {
    if (!this.governor) return;
    const actions = this.governor.advance(this.meter.liveSessionCostUsd());
    this.applyBudgetActions(actions);
  }

  private applyBudgetActions(actions: BudgetAction[]): void {
    for (const action of actions) {
      if (action.type === "warn") {
        const s = this.budgetStatus();
        this.emit_({
          type: "notice",
          level: "warn",
          text: `Budget warning: ${Math.round((s?.fraction ?? 0) * 100)}% of the session limit spent.`,
        });
      } else if (action.type === "inject-wrapup") {
        this.emit_({ type: "notice", level: "warn", text: "Budget limit reached — asking the agent to wrap up." });
        this.queue.pushText(action.message);
      } else if (action.type === "halt") {
        this.emit_({ type: "notice", level: "error", text: "Budget exhausted — tools are now blocked. Use /budget to raise the limit." });
        if (this.turnInFlight) void this.interrupt();
      }
    }
  }
}

function extractUsage(usage: unknown): TokenUsage | undefined {
  if (!usage || typeof usage !== "object") return undefined;
  const u = usage as Record<string, number>;
  const input = u.input_tokens ?? 0;
  const output = u.output_tokens ?? 0;
  const cacheRead = u.cache_read_input_tokens ?? 0;
  const cacheWrite = u.cache_creation_input_tokens ?? 0;
  if (input === 0 && output === 0 && cacheRead === 0 && cacheWrite === 0) return undefined;
  return { inputTokens: input, outputTokens: output, cacheReadTokens: cacheRead, cacheWriteTokens: cacheWrite };
}

function summarizeToolInput(name: string, input: unknown): string {
  if (!input || typeof input !== "object") return "";
  const i = input as Record<string, unknown>;
  if (typeof i.command === "string") return i.command.slice(0, 80);
  if (typeof i.file_path === "string") return String(i.file_path);
  if (typeof i.pattern === "string") return String(i.pattern);
  if (typeof i.url === "string") return String(i.url);
  if (typeof i.path === "string") return String(i.path);
  return "";
}
