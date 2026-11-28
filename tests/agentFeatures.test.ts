import { describe, expect, it } from "vitest";
import { LoopGuard, describeTrip, stableKey } from "../src/session/loopGuard.js";
import { planEstimate } from "../src/cost/estimate.js";
import { AgentSession } from "../src/session/agentSession.js";
import { DemoSession } from "../src/demo/demoSession.js";
import type { AppEvent } from "../src/session/events.js";

describe("LoopGuard", () => {
  it("trips when the same call fails three times in a row", () => {
    const g = new LoopGuard();
    for (let i = 1; i <= 2; i++) {
      g.recordCall(`t${i}`, "Bash", { command: "npm test" }, "npm test");
      expect(g.recordResult(`t${i}`, true)).toBeUndefined();
    }
    g.recordCall("t3", "Bash", { command: "npm test" }, "npm test");
    const trip = g.recordResult("t3", true);
    expect(trip).toMatchObject({ tool: "Bash", reason: "failing", count: 3 });
    expect(describeTrip(trip!)).toMatch(/npm test failed 3 times in a row/);
  });

  it("a success in between resets the count", () => {
    const g = new LoopGuard();
    const run = (id: string, err: boolean) => {
      g.recordCall(id, "Bash", { command: "npm test" }, "npm test");
      return g.recordResult(id, err);
    };
    run("a", true);
    run("b", true);
    run("c", false);
    expect(run("d", true)).toBeUndefined();
  });

  it("trips on the same call repeating, even when it succeeds", () => {
    const g = new LoopGuard({ maxRepeats: 4 });
    let trip;
    for (let i = 0; i < 4; i++) trip = g.recordCall(`r${i}`, "Read", { file_path: "a.ts" }, "a.ts");
    expect(trip).toMatchObject({ reason: "repeating", count: 4 });
  });

  it("trips once per prompt, and not at all when disabled", () => {
    const g = new LoopGuard({ maxRepeats: 2 });
    expect(g.recordCall("1", "Read", { file_path: "a" }, "a")).toBeUndefined();
    expect(g.recordCall("2", "Read", { file_path: "a" }, "a")).toBeDefined();
    expect(g.recordCall("3", "Read", { file_path: "a" }, "a")).toBeUndefined();
    g.reset();
    g.enabled = false;
    g.recordCall("4", "Read", { file_path: "a" }, "a");
    expect(g.recordCall("5", "Read", { file_path: "a" }, "a")).toBeUndefined();
  });

  it("treats inputs with the same content in a different key order as the same call", () => {
    expect(stableKey("Edit", { a: 1, b: { c: 2, d: 3 } })).toBe(stableKey("Edit", { b: { d: 3, c: 2 }, a: 1 }));
  });
});

describe("plan estimates", () => {
  it("sizes the estimate from the plan's steps", () => {
    const small = planEstimate("1. one\n2. two", "claude-sonnet-5-5", 30_000)!;
    const big = planEstimate(Array.from({ length: 10 }, (_, i) => `${i + 1}. step`).join("\n"), "claude-sonnet-5-5", 30_000)!;
    expect(small.steps).toBe(2);
    expect(big.steps).toBe(10);
    expect(big.cachedUsd).toBeGreaterThan(small.cachedUsd);
  });
});

describe("session wiring", () => {
  it("asks the engine for manual approvals explicitly, never the auto classifier", () => {
    const s = new AgentSession({ model: "claude-haiku-4-5", cwd: "/tmp/x" });
    const opts = (s as unknown as { buildOptions: () => Record<string, unknown> }).buildOptions();
    expect(opts.permissionMode).toBe("default");
    expect(opts.enableFileCheckpointing).toBe(true);
  });

  it("starts in plan mode and passes effort through when asked", () => {
    const s = new AgentSession({ model: "claude-haiku-4-5", cwd: "/tmp/x", mode: "plan", effort: "low" });
    const opts = (s as unknown as { buildOptions: () => Record<string, unknown> }).buildOptions();
    expect(opts).toMatchObject({ permissionMode: "plan", effort: "low" });
  });

  it("pauses a looping agent and says why", () => {
    const events: AppEvent[] = [];
    const s = new AgentSession({ model: "claude-haiku-4-5", cwd: "/tmp/x" });
    s.onEvent((e) => events.push(e));
    const feed = (m: unknown) => (s as unknown as { handleMessage: (m: unknown) => void }).handleMessage(m);
    for (let i = 0; i < 3; i++) {
      feed({ type: "assistant", parent_tool_use_id: null, message: { id: `m${i}`, content: [{ type: "tool_use", id: `tu${i}`, name: "Bash", input: { command: "npm test" } }] } });
      feed({ type: "user", parent_tool_use_id: null, message: { role: "user", content: [{ type: "tool_result", tool_use_id: `tu${i}`, is_error: true, content: "1 failed" }] } });
    }
    expect(events.some((e) => e.type === "notice" && /Loop guard/.test(e.text))).toBe(true);
  });

  it("won't undo while the agent is mid-turn", async () => {
    const s = new AgentSession({ model: "claude-haiku-4-5", cwd: "/tmp/x" });
    (s as unknown as { pendingTurns: number }).pendingTurns = 1;
    expect(await s.undo()).toMatch(/still working/);
  });
});

describe("the demo, end to end on the real session layer", () => {
  it("plans, gets approved, warns, wraps up, and halts — in that order", async () => {
    const session = new DemoSession({ cwd: "/tmp/demo", stepDelayMs: 1 });
    const events: AppEvent[] = [];
    const asked: string[] = [];
    const halted = new Promise<void>((resolve) => {
      session.onEvent((e) => {
        events.push(e);
        if (e.type === "permission-request") {
          asked.push(e.request.toolName);
          if (e.request.toolName === "ExitPlanMode") {
            e.request.resolve({ behavior: "allow", updatedInput: e.request.input, mode: "acceptEdits" });
          } else {
            e.request.resolve({ behavior: "allow", updatedInput: e.request.input });
          }
        }
        if (e.type === "budget-halted") resolve();
      });
    });
    expect(session.mode()).toBe("plan");
    session.start();
    session.send("fix the flaky login test");
    await halted;

    // Approving with auto-edit means the edit didn't ask; the shell command still did.
    expect(asked).toEqual(["ExitPlanMode", "Bash"]);
    expect(session.mode()).toBe("acceptEdits");
    const notices = events.filter((e): e is Extract<AppEvent, { type: "notice" }> => e.type === "notice").map((e) => e.text);
    const warn = notices.findIndex((t) => /Budget warning/.test(t));
    const wrap = notices.findIndex((t) => /asking the agent to wrap up/.test(t));
    const halt = notices.findIndex((t) => /Budget exhausted/.test(t));
    expect(warn).toBeGreaterThanOrEqual(0);
    expect(wrap).toBeGreaterThan(warn);
    expect(halt).toBeGreaterThan(wrap);
    expect(session.isHalted()).toBe(true);
    expect(session.activity().filesChanged).toEqual(["tests/auth/login.test.ts"]);
    expect(session.activity().lastAgentText).toMatch(/Not done: tests\/auth\/signup\.test\.ts/);
    await session.dispose();
  }, 20_000);
});
