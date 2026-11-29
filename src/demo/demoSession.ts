// `penny demo`: a scripted agent run through the REAL session layer.
//
// DemoSession replaces the Agent SDK with a script that feeds synthetic SDK
// messages into AgentSession's own translator. Everything downstream is the
// production code path — the cost meter, the budget governor's warn / wrap-up
// / halt transitions, permission prompts with diffs, the refusal after a halt,
// and /budget recovery. No API call is made and nothing is written to the
// ledger.

import type { CanUseTool, SDKMessage } from "@anthropic-ai/claude-agent-sdk";
import { AgentSession } from "../session/agentSession.js";
import { costUSD } from "../cost/pricing.js";
import type { InputQueue } from "../session/inputQueue.js";

export const DEMO_MODEL = "claude-opus-5-5";
export const DEMO_BUDGET_USD = 0.25;

interface Usage {
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
}

type Step =
  | { kind: "say"; text: string; usage?: Usage }
  | { kind: "tool"; name: string; input: Record<string, unknown>; ask?: boolean; say?: string; usage: Usage; after?: string };

const u = (input: number, output: number, cacheRead: number, cacheWrite: number): Usage => ({ input, output, cacheRead, cacheWrite });

const FIX_OLD = `  it("issues a session cookie", async () => {
    const res = await login(user);
    store.save(res.session);
    expect(await store.get(res.session.id)).toBeDefined();
  });`;

const FIX_NEW = `  it("issues a session cookie", async () => {
    const res = await login(user);
    await store.save(res.session);
    expect(await store.get(res.session.id)).toBeDefined();
  });`;

const PLAN = [
  "1. In tests/auth/login.test.ts, await store.save() before asserting on the session",
  "2. Run the auth suite to confirm it passes",
  "3. Check the other test suites for the same un-awaited save",
].join("\n");

// Starts in plan mode. Token counts are sized so the $0.25 budget is crossed
// at realistic points on Opus 5.5 pricing: 80% while the tests run, 100% just
// after, which triggers the governor's wrap-up turn.
const MAIN: Step[] = [
  { kind: "tool", name: "Grep", input: { pattern: "session cookie", path: "tests" }, say: "I'll start by finding the flaky test.", usage: u(1_200, 310, 0, 6_800) },
  { kind: "tool", name: "Read", input: { file_path: "tests/auth/login.test.ts" }, usage: u(900, 490, 8_000, 5_000) },
  {
    kind: "tool",
    name: "ExitPlanMode",
    ask: true,
    input: { plan: PLAN },
    say: "Found it: the test checks the store before `store.save()` has resolved, so it races. Here's my plan.",
    usage: u(300, 380, 9_500, 1_000),
  },
  { kind: "tool", name: "Edit", ask: true, input: { file_path: "tests/auth/login.test.ts", old_string: FIX_OLD, new_string: FIX_NEW }, usage: u(700, 1_280, 13_000, 4_800) },
  { kind: "tool", name: "Bash", ask: true, input: { command: "npm test -- tests/auth", description: "Run the auth tests" }, usage: u(600, 1_402, 17_800, 6_200), after: "✓ 12 passed (tests/auth) in 1.84s" },
  { kind: "tool", name: "Grep", input: { pattern: "store.save(", path: "tests" }, say: "All 12 pass. The same pattern may exist in other suites — checking.", usage: u(500, 900, 22_000, 5_000) },
];

const WRAP_UP: Step[] = [
  {
    kind: "say",
    text:
      "Wrapping up to stay within budget.\n\n" +
      "Done: fixed the race in tests/auth/login.test.ts (await store.save) — auth suite passes, 12/12.\n" +
      "Not done: tests/auth/signup.test.ts has the same un-awaited save. It's a one-line fix I haven't started.",
    usage: u(400, 345, 30_000, 500),
  },
];

const CONTINUE: Step[] = [
  {
    kind: "tool",
    name: "Edit",
    ask: true,
    input: {
      file_path: "tests/auth/signup.test.ts",
      old_string: "    store.save(res.session);",
      new_string: "    await store.save(res.session);",
    },
    say: "Picking up where I left off: the same fix in signup.test.ts.",
    usage: u(500, 260, 31_000, 1_200),
  },
  { kind: "say", text: "Done — both suites await the save now.", usage: u(300, 120, 32_000, 400) },
];

const OUTRO: Step[] = [
  {
    kind: "say",
    text:
      "This is a scripted demo, so that's the end of the story. To run the real agent on your code:\n" +
      "  export ANTHROPIC_API_KEY=sk-ant-...\n  penny agent --budget 1",
    usage: u(200, 60, 0, 0),
  },
];

function textOf(msg: { message: { content: unknown } }): string {
  const c = msg.message.content;
  return typeof c === "string" ? c : JSON.stringify(c);
}

export class DemoSession extends AgentSession {
  private interrupted = false;
  private continued = false;
  private msgCounter = 0;

  constructor(opts: { cwd: string; budgetUsd?: number; stepDelayMs?: number }) {
    super({ model: DEMO_MODEL, cwd: opts.cwd, budgetUsd: opts.budgetUsd ?? DEMO_BUDGET_USD, mode: "plan" });
    this.stepDelayMs = opts.stepDelayMs ?? 650;
  }

  private stepDelayMs: number;

  override async interrupt(): Promise<void> {
    this.interrupted = true;
  }

  override async setModel(model: string): Promise<void> {
    this.emit_({ type: "notice", level: "info", text: `(demo) The demo always runs as ${DEMO_MODEL}; ${model} applies in a real session.` });
  }

  override async undo(): Promise<string> {
    return "(demo) /undo restores the files the agent changed since your last prompt. The demo doesn't touch real files, so there's nothing to restore.";
  }

  override async dispose(): Promise<void> {
    this.generation += 1;
    this.queue.end();
  }

  protected override spawnQuery(): void {
    const gen = ++this.generation;
    void this.run(this.queue, gen);
  }

  private feed(msg: unknown): void {
    this.handleMessage(msg as SDKMessage);
  }

  private async run(queue: InputQueue, gen: number): Promise<void> {
    let cumulative = 0;
    const sessionId = "demo-session";
    this.feed({ type: "system", subtype: "init", session_id: sessionId, model: DEMO_MODEL, tools: ["Read", "Edit", "Write", "Bash", "Glob", "Grep"] });

    for await (const userMsg of queue) {
      if (gen !== this.generation) return;
      const prompt = textOf(userMsg);
      this.interrupted = false;
      let script: Step[];
      if (prompt.startsWith("BUDGET NOTICE")) script = WRAP_UP;
      else if (!this.started) script = MAIN;
      else if (!this.continued) {
        script = CONTINUE;
        this.continued = true;
      } else script = OUTRO;
      this.started = true;

      cumulative += await this.play(script, gen, queue);
      if (gen !== this.generation) return;
      this.feed({
        type: "result",
        subtype: this.interrupted ? "error_during_execution" : "success",
        is_error: false,
        num_turns: 1,
        total_cost_usd: cumulative,
        usage: { input_tokens: 0, output_tokens: 0, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 },
        modelUsage: {},
        permission_denials: [],
        queued_turn_count: 0,
        session_id: sessionId,
      });
    }
  }

  private started = false;

  /** Plays steps; folds a queued wrap-up notice in mid-turn like the engine does. Returns cost. */
  private async play(steps: Step[], gen: number, queue: InputQueue): Promise<number> {
    let spent = 0;
    const canUseTool = this.makeCanUseTool();
    for (const step of steps) {
      if (gen !== this.generation) return spent;
      if (this.interrupted) {
        this.emit_({ type: "notice", level: "warn", text: "Interrupted." });
        return spent;
      }
      await sleep(this.stepDelayMs);
      const id = `msg_demo_${++this.msgCounter}`;
      spent += costUSD(DEMO_MODEL, {
        inputTokens: step.usage?.input ?? 0,
        outputTokens: step.usage?.output ?? 0,
        cacheReadTokens: step.usage?.cacheRead ?? 0,
        cacheWriteTokens: step.usage?.cacheWrite ?? 0,
      });
      const say = step.kind === "say" ? step.text : step.say;
      if (say) {
        await this.stream(say, gen);
        this.feed(this.assistant(id, [{ type: "text", text: say }], step.usage));
      }
      if (step.kind === "tool") {
        this.feed(this.assistant(id, [{ type: "tool_use", id: `tu_${id}`, name: step.name, input: step.input }], step.usage));
        // Approving a plan with auto-edit means edits stop asking, as in the engine.
        const autoEdit = this.mode() === "acceptEdits" && (step.name === "Edit" || step.name === "Write");
        if (step.ask && !autoEdit) {
          const decision = await canUseTool(step.name, step.input, {
            signal: new AbortController().signal,
            suggestions: [],
            toolUseID: `tu_${id}`,
            requestId: `req_${id}`,
          } as Parameters<CanUseTool>[2]);
          if (gen !== this.generation) return spent;
          if (!decision || decision.behavior === "deny") {
            const text = this.isHalted() ? "Tools are blocked by the budget — stopping here." : "Understood — I'll leave that alone.";
            await this.stream(text, gen);
            this.feed(this.assistant(`${id}_deny`, [{ type: "text", text }]));
            return spent;
          }
        }
        if (step.after) {
          await sleep(this.stepDelayMs);
          this.emit_({ type: "notice", level: "info", text: step.after });
        }
      }
      // The engine folds a message queued mid-turn (the governor's wrap-up
      // notice) into the running turn rather than starting a new one.
      const pending = queue.takeBuffered();
      if (pending) {
        if (textOf(pending).startsWith("BUDGET NOTICE")) return spent + (await this.play(WRAP_UP, gen, queue));
        queue.push(pending);
      }
    }
    return spent;
  }

  private assistant(id: string, content: unknown[], usage?: Usage): unknown {
    return {
      type: "assistant",
      message: {
        id,
        role: "assistant",
        content,
        usage: usage && {
          input_tokens: usage.input,
          output_tokens: usage.output,
          cache_read_input_tokens: usage.cacheRead,
          cache_creation_input_tokens: usage.cacheWrite,
        },
      },
      parent_tool_use_id: null,
      session_id: "demo-session",
    };
  }

  private async stream(text: string, gen: number): Promise<void> {
    for (let i = 0; i < text.length; i += 4) {
      if (gen !== this.generation || this.interrupted) return;
      this.emit_({ type: "text-delta", text: text.slice(i, i + 4) });
      await sleep(12);
    }
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}
