// Event-translation tests: feed AgentSession realistic SDK messages (shapes
// captured from a real engine run via --debug-json) and assert the normalized
// AppEvents, meter accumulation, budget actions, and ledger records.

import { describe, expect, it } from "vitest";
import { AgentSession } from "../src/session/agentSession.js";
import type { AppEvent } from "../src/session/events.js";
import type { LedgerRecord } from "../src/cost/ledger.js";

// Realistic message fixtures (field shapes verified against SDK 0.3.205).
const initMsg = {
  type: "system",
  subtype: "init",
  session_id: "sess-123",
  model: "claude-haiku-4-5",
  tools: ["Read", "Bash"],
  cwd: "/tmp/x",
  uuid: "u1",
};

function assistantMsg(text: string, usage?: Record<string, number>, id?: string) {
  return {
    type: "assistant",
    message: {
      id,
      role: "assistant",
      content: [{ type: "text", text }],
      usage,
    },
    parent_tool_use_id: null,
    session_id: "sess-123",
    uuid: "u2",
  };
}

function toolUseMsg(name: string, input: Record<string, unknown>) {
  return {
    type: "assistant",
    message: {
      role: "assistant",
      content: [{ type: "tool_use", id: "tu1", name, input }],
      usage: { input_tokens: 100, output_tokens: 50 },
    },
    parent_tool_use_id: null,
    session_id: "sess-123",
    uuid: "u3",
  };
}

function resultMsg(totalCostUsd: number) {
  return {
    type: "result",
    subtype: "success",
    is_error: false,
    num_turns: 1,
    total_cost_usd: totalCostUsd,
    usage: {
      input_tokens: 1000,
      output_tokens: 200,
      cache_creation_input_tokens: 0,
      cache_read_input_tokens: 500,
    },
    modelUsage: {},
    permission_denials: [],
    session_id: "sess-123",
    uuid: "u4",
  };
}

interface Harness {
  session: AgentSession;
  events: AppEvent[];
  ledger: LedgerRecord[];
  feed: (msg: unknown) => void;
}

function makeHarness(budgetUsd?: number, carriedOverUsd?: number): Harness {
  const events: AppEvent[] = [];
  const ledger: LedgerRecord[] = [];
  const session = new AgentSession({
    model: "claude-haiku-4-5",
    cwd: "/tmp/x",
    budgetUsd,
    carriedOverUsd,
    onLedgerRecord: (rec) => ledger.push(rec),
  });
  session.onEvent((e) => events.push(e));
  // Drive the private translator directly — no engine process needed.
  const feed = (msg: unknown) =>
    (session as unknown as { handleMessage: (m: unknown) => void }).handleMessage(msg);
  return { session, events, ledger, feed };
}

describe("AgentSession message translation", () => {
  it("translates init into session-init", () => {
    const h = makeHarness();
    h.feed(initMsg);
    expect(h.events[0]).toMatchObject({
      type: "session-init",
      sessionId: "sess-123",
      model: "claude-haiku-4-5",
    });
    expect(h.session.currentSessionId()).toBe("sess-123");
  });

  it("translates text blocks and accumulates usage", () => {
    const h = makeHarness();
    h.feed(initMsg);
    h.feed(assistantMsg("Hello!", { input_tokens: 1000, output_tokens: 100 }));
    const types = h.events.map((e) => e.type);
    expect(types).toContain("assistant-text");
    expect(types).toContain("usage");
    // haiku: 1000 in + 100 out = $0.0015
    expect(h.session.liveCostUsd()).toBeCloseTo(0.0015, 6);
  });

  it("translates tool_use into tool-start with a summary", () => {
    const h = makeHarness();
    h.feed(initMsg);
    h.feed(toolUseMsg("Bash", { command: "ls -la" }));
    const tool = h.events.find((e) => e.type === "tool-start");
    expect(tool).toMatchObject({ toolName: "Bash", summary: "ls -la" });
  });

  it("reconciles turn cost from the result and writes a ledger record", () => {
    const h = makeHarness();
    h.feed(initMsg);
    h.feed(assistantMsg("working", { input_tokens: 10, output_tokens: 10 }));
    h.feed(resultMsg(0.042));
    expect(h.session.meterSnapshot().sessionCostUsd).toBeCloseTo(0.042, 8);
    expect(h.ledger).toHaveLength(1);
    expect(h.ledger[0]).toMatchObject({ sessionId: "sess-123", costUsd: 0.042 });
    const types = h.events.map((e) => e.type);
    expect(types).toContain("turn-complete");
    expect(types).toContain("session-idle");
  });

  it("fires budget warn and wrap-up as reported spend crosses thresholds", () => {
    const h = makeHarness(0.05); // 5-cent budget
    h.feed(initMsg);
    // Big usage on haiku: 30M input tokens ≈ $30 ≫ budget → mid-turn advance fires
    h.feed(assistantMsg("expensive", { input_tokens: 30_000_000, output_tokens: 0 }));
    const notices = h.events.filter((e) => e.type === "notice");
    expect(notices.length).toBeGreaterThanOrEqual(2); // warn + wrap-up (+ maybe halt)
    expect(h.session.budgetStatus()?.state).toMatch(/wrapping_up|halted/);
  });

  it("halts after the wrap-up turn completes and blocks tools", () => {
    const h = makeHarness(0.05);
    h.feed(initMsg);
    // haiku: 55k input tokens = $0.055 → 110% of the $0.05 budget (past wrap, under the 120% kill)
    h.feed(assistantMsg("expensive", { input_tokens: 55_000, output_tokens: 0 }));
    expect(h.session.budgetStatus()?.state).toBe("wrapping_up");
    h.feed(resultMsg(20)); // the wrap-up turn ends
    expect(h.session.budgetStatus()?.state).toBe("halted");
    expect(h.session.isHalted()).toBe(true);
  });

  it("writes each turn's own cost to the ledger, not the SDK's running total", () => {
    const h = makeHarness();
    h.feed(initMsg);
    h.feed(resultMsg(0.042));
    h.feed(resultMsg(0.1)); // cumulative: this turn cost 0.058
    expect(h.ledger.map((r) => r.costUsd)).toEqual([expect.closeTo(0.042, 8), expect.closeTo(0.058, 8)]);
    expect(h.session.meterSnapshot().sessionCostUsd).toBeCloseTo(0.1, 8);
  });

  it("counts usage once per API message across its content-block messages", () => {
    const h = makeHarness();
    h.feed(initMsg);
    const usage = { input_tokens: 1000, output_tokens: 100 };
    h.feed(assistantMsg("let me look", usage, "msg_a"));
    h.feed(assistantMsg("(tool call block)", usage, "msg_a"));
    expect(h.session.liveCostUsd()).toBeCloseTo(0.0015, 6);
  });

  it("refuses new prompts once the budget has halted the session", () => {
    const h = makeHarness(0.05);
    h.feed(initMsg);
    h.feed(assistantMsg("expensive", { input_tokens: 55_000, output_tokens: 0 }));
    h.feed(resultMsg(0.055));
    expect(h.session.isHalted()).toBe(true);
    expect(h.session.send("keep going")).toBe(false);
    expect(h.events.at(-1)).toMatchObject({ type: "notice", level: "error" });
  });

  it("sizes the SDK backstop against spend already incurred", () => {
    const h = makeHarness(1.0, 0.5); // resumed with $0.50 already spent
    const opts = (h.session as unknown as { buildOptions: () => { maxBudgetUsd?: number } }).buildOptions();
    expect(opts.maxBudgetUsd).toBeCloseTo(1.3 - 0.5, 8);
  });

  it("surfaces auth-failed assistant messages without crashing", () => {
    const h = makeHarness();
    h.feed(initMsg);
    h.feed({
      type: "assistant",
      error: "authentication_failed",
      message: { role: "assistant", content: [{ type: "text", text: "Not logged in · Please run /login" }] },
      parent_tool_use_id: null,
      session_id: "sess-123",
      uuid: "u9",
    });
    // Text still surfaces so the user sees what happened.
    expect(h.events.some((e) => e.type === "assistant-text")).toBe(true);
  });

  it("records activity for handoffs and drops calls the user denied", async () => {
    const h = makeHarness();
    h.feed(initMsg);
    h.feed({
      type: "assistant",
      message: { id: "m1", role: "assistant", content: [{ type: "tool_use", id: "tu-edit", name: "Edit", input: { file_path: "src/a.ts" } }] },
      parent_tool_use_id: null,
      session_id: "sess-123",
    });
    const canUseTool = (h.session as unknown as { makeCanUseTool: () => (n: string, i: unknown, o: unknown) => Promise<unknown> }).makeCanUseTool();
    const pending = canUseTool("Edit", { file_path: "src/a.ts" }, { signal: new AbortController().signal, toolUseID: "tu-edit" });
    const req = h.events.find((e) => e.type === "permission-request");
    if (req?.type !== "permission-request") throw new Error("no permission request");
    req.request.resolve({ behavior: "deny", message: "no" });
    await pending;
    expect(h.session.activity().filesChanged).toEqual([]);
  });

  it("ignores subagent text and usage when tracking the main conversation", () => {
    const h = makeHarness();
    h.feed(initMsg);
    h.feed({ ...assistantMsg("main says hi", { input_tokens: 5_000, output_tokens: 10 }, "m1") });
    h.feed({ ...assistantMsg("subagent chatter", { input_tokens: 90_000, output_tokens: 10 }, "m2"), parent_tool_use_id: "tu-task" });
    expect(h.session.activity()).toMatchObject({ lastAgentText: "main says hi", contextTokens: 5_000 });
  });

  it("emits budget-halted once the wrap-up turn ends", () => {
    const h = makeHarness(0.05);
    h.feed(initMsg);
    h.feed(assistantMsg("expensive", { input_tokens: 55_000, output_tokens: 0 }));
    h.feed(resultMsg(0.055));
    expect(h.events.filter((e) => e.type === "budget-halted")).toHaveLength(1);
  });

  it("nudges once when the context gets expensive to re-read", () => {
    const h = makeHarness();
    h.feed(initMsg);
    h.feed(assistantMsg("big", { input_tokens: 2_000, cache_read_input_tokens: 160_000, output_tokens: 10 }, "m1"));
    h.feed(assistantMsg("bigger", { input_tokens: 2_000, cache_read_input_tokens: 170_000, output_tokens: 10 }, "m2"));
    const nudges = h.events.filter((e) => e.type === "notice" && /Context is \d+k tokens/.test(e.text));
    expect(nudges).toHaveLength(1);
  });

  it("passes project memory to the engine as a system-prompt addition", () => {
    const session = new AgentSession({ model: "claude-haiku-4-5", cwd: "/tmp/x", systemPromptAppend: "# Project memory\n- use pnpm" });
    const opts = (session as unknown as { buildOptions: () => { systemPrompt: unknown } }).buildOptions();
    expect(opts.systemPrompt).toEqual({ type: "preset", preset: "claude_code", append: "# Project memory\n- use pnpm" });
  });
});
