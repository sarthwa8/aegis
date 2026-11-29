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
import { BudgetGovernor, type BudgetAction, type BudgetStatus } from "../cost/budget.js";
import type { TokenUsage } from "../cost/pricing.js";
import type { LedgerRecord } from "../cost/ledger.js";
import type { MeterSnapshot } from "../cost/meter.js";
import { resolveRate, formatUSD } from "../cost/pricing.js";
import { ActivityTracker, type ActivitySnapshot } from "./activity.js";
import { LoopGuard, describeTrip, type LoopTrip } from "./loopGuard.js";
import { randomUUID } from "node:crypto";

export type Effort = "low" | "medium" | "high" | "xhigh" | "max";
export const EFFORT_LEVELS: Effort[] = ["low", "medium", "high", "xhigh", "max"];
export type SessionMode = "default" | "plan" | "acceptEdits";

/** Context size at which Penny suggests a handoff to start lean. */
export const CONTEXT_NUDGE_TOKENS = 150_000;

/** The SDK's own hard stop sits this far above the graceful governor. */
export const BACKSTOP_MULTIPLIER = 1.3;

export interface AgentSessionOptions {
  model: string;
  cwd: string;
  budgetUsd?: number;
  carriedOverUsd?: number;
  resumeSessionId?: string;
  settingSources?: ("user" | "project" | "local")[];
  /** Appended to the Claude Code system prompt (project memory). */
  systemPromptAppend?: string;
  /** Starting permission mode; `plan` = read-only investigation until a plan is approved. */
  mode?: SessionMode;
  /** Reasoning effort — the biggest cost lever after the model itself. */
  effort?: Effort;
  /** Sink for a per-turn ledger record. */
  onLedgerRecord?: (rec: LedgerRecord) => void;
  /** Raw SDK message tap for --debug-json. */
  onRawMessage?: (msg: SDKMessage) => void;
}

/** What the UI needs from a session — implemented by AgentSession and the demo. */
export interface SessionLike {
  onEvent(handler: (e: AppEvent) => void): void;
  off(event: "event", handler: (e: AppEvent) => void): unknown;
  /** Returns false when the session refused the prompt (budget halted). */
  send(text: string): boolean;
  interrupt(): Promise<void>;
  setModel(model: string): Promise<void>;
  setBudget(limitUsd: number): void;
  budgetStatus(): BudgetStatus | undefined;
  meterSnapshot(): MeterSnapshot;
  liveCostUsd(): number;
  spentThisRunUsd(): number;
  isHalted(): boolean;
  currentSessionId(): string | undefined;
  activity(): ActivitySnapshot;
  /** Restore files the agent changed since your last prompt. */
  undo(): Promise<string>;
  setEffort(level: Effort): Promise<void>;
  effort(): Effort | undefined;
  setMode(mode: SessionMode): Promise<void>;
  mode(): SessionMode;
  setLoopGuard(on: boolean): void;
  modelName(): string;
  dispose(): Promise<void>;
}

export class AgentSession extends EventEmitter implements SessionLike {
  protected q: Query | null = null;
  protected queue = new InputQueue();
  protected generation = 0;
  private meter: CostMeter;
  private governor?: BudgetGovernor;
  protected opts: AgentSessionOptions;
  private sessionId?: string;
  private disposed = false;
  private pendingTurns = 0;
  private backstopStale = false;
  private firstPrompt = "";
  protected tracker = new ActivityTracker();
  private contextNudged = false;
  protected loopGuard = new LoopGuard();
  private promptIds: string[] = [];
  private currentMode: SessionMode;

  constructor(opts: AgentSessionOptions) {
    super();
    this.opts = { ...opts };
    this.meter = new CostMeter(opts.model, opts.carriedOverUsd ?? 0);
    if (opts.budgetUsd) this.governor = new BudgetGovernor(opts.budgetUsd);
    this.sessionId = opts.resumeSessionId;
    this.currentMode = opts.mode ?? "default";
  }

  /** Subscribe to normalized events. */
  onEvent(handler: (e: AppEvent) => void): void {
    this.on("event", handler);
  }

  protected emit_(e: AppEvent): void {
    this.emit("event", e);
  }

  start(): void {
    this.spawnQuery();
  }

  /**
   * Send a user turn. Refused once the budget has halted the session: a
   * text-only turn still costs money, so a halt has to stop new prompts too.
   */
  send(text: string): boolean {
    if (this.isHalted()) {
      this.emit_({
        type: "notice",
        level: "error",
        text: "Budget exhausted — not sent. Raise the limit with /budget <usd> to continue.",
      });
      return false;
    }
    if (!this.firstPrompt) this.firstPrompt = text;
    if (this.backstopStale && !this.isBusy()) this.restartQuery();
    this.pendingTurns += 1;
    this.loopGuard.reset();
    const id = randomUUID();
    this.promptIds.push(id);
    this.queue.pushText(text, id);
    return true;
  }

  async undo(): Promise<string> {
    if (this.isBusy()) return "The agent is still working. Press Esc to stop it, then /undo.";
    const id = this.promptIds.at(-1);
    if (!id || !this.q) return "Nothing to undo yet.";
    try {
      const r = await this.q.rewindFiles(id);
      if (!r.canRewind) return `Can't undo: ${r.error ?? "no checkpoint for that prompt"}.`;
      const files = r.filesChanged ?? [];
      if (files.length === 0) return "Your last prompt didn't change any files.";
      this.promptIds.pop();
      return `Restored ${files.length} file${files.length === 1 ? "" : "s"} to how they were before your last prompt: ${files.join(", ")}`;
    } catch (err) {
      return `Undo failed: ${err instanceof Error ? err.message : String(err)}`;
    }
  }

  async setEffort(level: Effort): Promise<void> {
    this.opts.effort = level;
    await this.q?.applyFlagSettings({ effortLevel: level });
  }

  effort(): Effort | undefined {
    return this.opts.effort;
  }

  async setMode(mode: SessionMode): Promise<void> {
    this.currentMode = mode;
    await this.q?.setPermissionMode(mode);
  }

  mode(): SessionMode {
    return this.currentMode;
  }

  setLoopGuard(on: boolean): void {
    this.loopGuard.enabled = on;
  }

  firstUserPrompt(): string {
    return this.firstPrompt;
  }

  /** True while a turn is running — used by crash-safety to decide whether to mark interrupted. */
  isBusy(): boolean {
    return this.pendingTurns > 0;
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

  meterSnapshot(): MeterSnapshot {
    return this.meter.snapshot();
  }

  liveCostUsd(): number {
    return this.meter.liveSessionCostUsd();
  }

  spentThisRunUsd(): number {
    return this.meter.spentThisRunUsd();
  }

  budgetStatus(): BudgetStatus | undefined {
    return this.governor?.status(this.meter.liveSessionCostUsd());
  }

  setBudget(limitUsd: number): void {
    if (this.governor) {
      this.governor.setLimit(limitUsd, this.meter.liveSessionCostUsd());
    } else {
      this.governor = new BudgetGovernor(limitUsd);
    }
    this.opts.budgetUsd = limitUsd;
    // The SDK's hard stop is fixed when a query starts; rebuild it before the next turn.
    this.backstopStale = true;
  }

  isHalted(): boolean {
    return this.governor?.toolsBlocked ?? false;
  }

  currentSessionId(): string | undefined {
    return this.sessionId;
  }

  activity(): ActivitySnapshot {
    return this.tracker.snapshot();
  }

  budgetLimitUsd(): number | undefined {
    return this.opts.budgetUsd;
  }

  modelName(): string {
    return this.opts.model;
  }

  async dispose(): Promise<void> {
    this.disposed = true;
    this.queue.end();
    const q = this.q;
    this.q = null;
    try {
      if (this.isBusy()) await q?.interrupt();
    } catch {
      // ignore
    }
    try {
      q?.close();
    } catch {
      // already closed
    }
  }

  /** The SDK backstop for a new query: counts only spend from this query onward. */
  private backstopUsd(): number | undefined {
    if (!this.opts.budgetUsd) return undefined;
    const remaining = this.opts.budgetUsd * BACKSTOP_MULTIPLIER - this.meter.liveSessionCostUsd();
    return Math.max(0.01, remaining);
  }

  protected makeCanUseTool() {
    return createCanUseTool({
      emit: (e) => this.emit_(e),
      isHalted: () => this.isHalted(),
      onDenied: (id) => {
        if (id) this.tracker.recordDenied(id);
      },
      onModeChange: (mode) => {
        this.currentMode = mode;
      },
    });
  }

  private buildOptions(): Options {
    const canUseTool = this.makeCanUseTool();
    const options: Options = {
      model: this.opts.model,
      cwd: this.opts.cwd,
      canUseTool,
      // Explicit: left unset, the engine may start in `auto`, where a classifier
      // approves tool calls and Penny's permission prompts never appear.
      permissionMode: this.currentMode,
      enableFileCheckpointing: true,
      includePartialMessages: true,
      settingSources: this.opts.settingSources ?? [],
      systemPrompt: this.opts.systemPromptAppend
        ? { type: "preset", preset: "claude_code", append: this.opts.systemPromptAppend }
        : { type: "preset", preset: "claude_code" },
      stderr: () => {}, // swallow engine stderr so it can't corrupt Ink output
    };
    if (this.sessionId) options.resume = this.sessionId;
    if (this.opts.effort) options.effort = this.opts.effort;
    const backstop = this.backstopUsd();
    if (backstop !== undefined) options.maxBudgetUsd = backstop;
    return options;
  }

  protected spawnQuery(): void {
    const gen = ++this.generation;
    const q = query({ prompt: this.queue, options: this.buildOptions() });
    this.q = q;
    void this.consume(q, gen);
  }

  /** Replace the running query with a fresh one resumed on the same session. */
  private restartQuery(): void {
    this.backstopStale = false;
    const old = this.q;
    const oldQueue = this.queue;
    this.queue = new InputQueue();
    this.generation += 1; // orphan the old consumer before it can react
    oldQueue.end();
    try {
      old?.close();
    } catch {
      // already closed
    }
    this.meter.rebaseQuery();
    this.spawnQuery();
  }

  private async consume(q: Query, gen: number): Promise<void> {
    try {
      for await (const msg of q) {
        if (gen !== this.generation) return;
        this.opts.onRawMessage?.(msg);
        this.handleMessage(msg);
      }
    } catch (err) {
      if (this.disposed || gen !== this.generation) return;
      const message = err instanceof Error ? err.message : String(err);
      if (this.sessionId) {
        this.emit_({ type: "notice", text: `Agent stream error: ${message}. Reconnecting…`, level: "warn" });
        // Crash recovery: rebuild the query against the same session. The meter
        // rebases so the new query's cumulative cost figures add onto prior spend.
        this.pendingTurns = 0;
        this.meter.rebaseQuery();
        this.spawnQuery();
        this.emit_({ type: "session-idle" });
      } else {
        this.pendingTurns = 0;
        this.emit_({ type: "session-error", message });
      }
    }
  }

  protected handleMessage(msg: SDKMessage): void {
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
      case "user":
        this.handleToolResults(msg);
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
    const content = (msg.message?.content ?? []) as unknown[];
    const mainAgent = !msg.parent_tool_use_id;
    for (const block of content) {
      const b = block as { type?: string; text?: string; name?: string; id?: string; input?: unknown };
      if (b.type === "text" && b.text) {
        if (mainAgent) this.tracker.recordText(b.text);
        this.emit_({ type: "assistant-text", text: b.text });
      } else if (b.type === "thinking") {
        const t = (block as { thinking?: string }).thinking;
        if (t) this.emit_({ type: "thinking", text: t });
      } else if (b.type === "tool_use") {
        if (b.input && typeof b.input === "object") {
          this.tracker.recordToolUse(b.id ?? "", b.name ?? "tool", b.input as Record<string, unknown>);
        }
        this.onLoopTrip(this.loopGuard.recordCall(b.id ?? "", b.name ?? "tool", b.input, summarizeToolInput(b.name ?? "", b.input)));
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
      // The SDK delivers one API response as several messages sharing an id and
      // identical usage; keying by id keeps the live meter from double counting.
      this.meter.addUsage(usage, (msg.message as { id?: string } | undefined)?.id);
      if (mainAgent) {
        this.tracker.recordUsage(usage);
        this.maybeNudgeContext();
      }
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
    // result.usage is per-turn for the main loop; total_cost_usd is cumulative.
    const usage = extractUsage(msg.usage);
    const reported = typeof msg.total_cost_usd === "number" ? msg.total_cost_usd : undefined;
    const turnCostUsd = this.meter.completeTurn(reported);

    const queued = (msg as { queued_turn_count?: number }).queued_turn_count;
    this.pendingTurns = typeof queued === "number" ? queued : Math.max(0, this.pendingTurns - 1);

    if (this.opts.onLedgerRecord && this.sessionId) {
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
        costUsd: turnCostUsd,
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

    if (msg.subtype === "error_max_budget_usd") {
      this.emit_({
        type: "notice",
        level: "error",
        text: "Hard budget backstop reached — the engine stopped this turn. Use /budget to raise the limit.",
      });
    }

    // A wrap-up turn just ended → halt.
    if (this.governor) {
      const actions = this.governor.onTurnComplete();
      this.applyBudgetActions(actions);
    }
    if (!this.isBusy()) this.emit_({ type: "session-idle" });
  }

  private handleToolResults(msg: Extract<SDKMessage, { type: "user" }>): void {
    const content = (msg.message as { content?: unknown }).content;
    if (!Array.isArray(content)) return;
    for (const block of content) {
      const b = block as { type?: string; tool_use_id?: string; is_error?: boolean };
      if (b.type === "tool_result" && b.tool_use_id) {
        this.onLoopTrip(this.loopGuard.recordResult(b.tool_use_id, Boolean(b.is_error)));
      }
    }
  }

  private onLoopTrip(trip: LoopTrip | undefined): void {
    if (!trip) return;
    this.emit_({ type: "notice", level: "warn", text: describeTrip(trip) });
    if (this.isBusy()) void this.interrupt();
  }

  /** Once per session: a big context makes every turn re-pay for it. */
  private maybeNudgeContext(): void {
    const ctx = this.tracker.snapshot().contextTokens;
    if (this.contextNudged || ctx < CONTEXT_NUDGE_TOKENS) return;
    this.contextNudged = true;
    const rate = resolveRate(this.opts.model);
    const perTurn = rate ? ` (about ${formatUSD((ctx / 1e6) * rate.cacheRead)} per request, even from cache)` : "";
    this.emit_({
      type: "notice",
      level: "warn",
      text: `Context is ${Math.round(ctx / 1000)}k tokens and every request re-reads it${perTurn}. /handoff then /pickup starts a lean session.`,
    });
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
        this.pendingTurns += 1;
        this.queue.pushText(action.message);
      } else if (action.type === "halt") {
        this.emit_({ type: "notice", level: "error", text: "Budget exhausted — tools are now blocked. Use /budget to raise the limit." });
        if (this.isBusy()) void this.interrupt();
        this.emit_({ type: "budget-halted" });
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
