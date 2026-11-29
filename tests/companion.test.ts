import { afterEach, beforeEach, describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { parseCodexSession, patchEdits } from "../src/agents/codex.js";
import { parseClaudeSession } from "../src/agents/claude.js";
import { addedLines } from "../src/agents/types.js";
import { attribute, isTrivial, summarize, editsForFile } from "../src/blame.js";
import { applyBlock, syncMemory } from "../src/memorySync.js";
import { addMemory } from "../src/memory.js";
import { describeWindow, summarizeUsage, untilReset, windowName } from "../src/usage.js";
import { installPenny } from "../src/claudecode/settings.js";

const L = (o: unknown) => JSON.stringify(o);

// Codex rollout lines, shaped per openai/codex codex-rs/protocol.
const CODEX = [
  L({ timestamp: "2026-11-28T09:00:00.000Z", type: "session_meta", payload: { id: "thread-1", cwd: "/work/api" } }),
  L({ timestamp: "2026-11-28T09:00:01.000Z", type: "turn_context", payload: { model: "gpt-5.3-codex", cwd: "/work/api" } }),
  L({ timestamp: "2026-11-28T09:00:02.000Z", type: "event_msg", payload: { type: "user_message", message: "add pagination to orders" } }),
  L({
    timestamp: "2026-11-28T09:01:00.000Z",
    type: "response_item",
    payload: { type: "custom_tool_call", name: "apply_patch", input: "*** Begin Patch\n*** Update File: src/orders.ts\n@@\n-const limit = 50;\n+const limit = Number(q.limit ?? 20);\n+const offset = Number(q.offset ?? 0);\n*** End Patch" },
  }),
  L({ timestamp: "2026-11-28T09:01:30.000Z", type: "response_item", payload: { type: "function_call", name: "shell", arguments: L({ command: ["bash", "-lc", "npm test"] }) } }),
  L({
    timestamp: "2026-11-28T09:02:00.000Z",
    type: "event_msg",
    payload: {
      type: "token_count",
      info: { total_token_usage: { input_tokens: 12000, cached_input_tokens: 8000, output_tokens: 900, reasoning_output_tokens: 300, total_tokens: 12900 } },
      rate_limits: { primary: { used_percent: 42.5, window_minutes: 300, resets_at: 1800000000 }, secondary: { used_percent: 18, window_minutes: 10080 }, plan_type: "plus" },
    },
  }),
  L({ timestamp: "2026-11-28T09:02:05.000Z", type: "event_msg", payload: { type: "agent_message", message: "Pagination added; tests pass." } }),
].join("\n");

describe("Codex sessions", () => {
  const s = parseCodexSession(CODEX, "/x/rollout-2026-11-28-thread-1.jsonl");
  it("reads project, prompt, model and the agent's last words", () => {
    expect(s).toMatchObject({ agent: "codex", id: "thread-1", cwd: "/work/api", model: "gpt-5.3-codex", firstPrompt: "add pagination to orders", lastAgentText: "Pagination added; tests pass." });
  });
  it("reads cumulative token usage, separating cached input", () => {
    expect(s.tokens).toEqual({ input: 4000, output: 900, cacheRead: 8000, cacheWrite: 0 });
    expect(s.costUsd).toBeUndefined();
  });
  it("reads the plan's rate-limit windows", () => {
    expect(s.limits).toMatchObject({ plan: "plus", primary: { usedPercent: 42.5, windowMinutes: 300 }, secondary: { usedPercent: 18 } });
  });
  it("turns apply_patch calls into edits and shell calls into commands", () => {
    expect(s.edits).toEqual([{ file: path.join("/work/api", "src/orders.ts"), added: ["const limit = Number(q.limit ?? 20);", "const offset = Number(q.offset ?? 0);"], ts: "2026-11-28T09:01:00.000Z", prompt: "add pagination to orders" }]);
    expect(s.commands).toEqual(["npm test"]);
  });
  it("handles added and multi-file patches", () => {
    const e = patchEdits("*** Begin Patch\n*** Add File: a.ts\n+one\n*** Update File: b.ts\n+two\n*** Delete File: c.ts\n*** End Patch", "/r", "t", "p");
    expect(e.map((x) => [x.file, x.added])).toEqual([[path.join("/r", "a.ts"), ["one"]], [path.join("/r", "b.ts"), ["two"]]]);
  });
});

describe("Claude Code sessions", () => {
  const text = [
    L({ type: "user", sessionId: "c1", cwd: "/work/api", timestamp: "2026-11-28T10:00:00Z", message: { role: "user", content: "fix the login race" } }),
    L({
      type: "assistant", sessionId: "c1", cwd: "/work/api", timestamp: "2026-11-28T10:01:00Z",
      message: { id: "m1", model: "claude-opus-5-5", content: [{ type: "tool_use", id: "t1", name: "Edit", input: { file_path: "/work/api/src/login.ts", old_string: "save(s);\nreturn ok;", new_string: "await save(s);\nreturn ok;" } }], usage: { input_tokens: 100, output_tokens: 50 } },
    }),
    L({ type: "assistant", sessionId: "c1", cwd: "/work/api", timestamp: "2026-11-28T10:02:00Z", message: { id: "m2", model: "claude-opus-5-5", content: [{ type: "text", text: "Fixed." }], usage: { input_tokens: 10, output_tokens: 5 } } }),
  ].join("\n");
  it("records edits with only the lines they introduced, and the prompt behind them", () => {
    const s = parseClaudeSession(text, "/p/c1.jsonl");
    expect(s.edits).toEqual([{ file: "/work/api/src/login.ts", added: ["await save(s);"], ts: "2026-11-28T10:01:00Z", prompt: "fix the login race" }]);
    expect(s.lastAgentText).toBe("Fixed.");
    expect(s.costUsd).toBeGreaterThan(0);
  });
});

describe("AI blame", () => {
  it("diffs before/after text into added lines", () => {
    expect(addedLines("a\nb\nc", "a\nB\nc\nd")).toEqual(["B", "d"]);
  });
  it("attributes each line to the latest edit that introduced it, skipping trivial lines", () => {
    const edits = [
      { file: "f", added: ["const x = 1;", "}"], ts: "2026-01-01", prompt: "first", agent: "codex" as const, sessionId: "a" },
      { file: "f", added: ["const x = 1;"], ts: "2026-02-01", prompt: "second", agent: "claude-code" as const, sessionId: "b" },
    ];
    const a = attribute(["const x = 1;", "}", "const hand = 2;"], edits);
    expect(a[0]).toMatchObject({ agent: "claude-code", prompt: "second" });
    expect(a[1].agent).toBeUndefined();
    expect(a[2].agent).toBeUndefined();
    expect(isTrivial("  });")).toBe(true);
    const sum = summarize("f", a, []);
    expect(sum).toMatchObject({ meaningful: 2, attributed: 1 });
  });
  it("matches edits to the file whether the agent used absolute or relative paths", () => {
    const sessions = [parseCodexSession(CODEX, "/x/rollout-thread-1.jsonl")];
    expect(editsForFile(sessions, "/work/api/src/orders.ts")).toHaveLength(1);
  });
});

describe("one memory for every agent", () => {
  let dir: string;
  beforeEach(() => (dir = fs.mkdtempSync(path.join(os.tmpdir(), "penny-mem-"))));
  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

  it("adds a managed block without touching the rest of the file, and replaces it in place", () => {
    const mine = "# My project\n\nUse tabs.\n";
    const once = applyBlock(mine, ["use pnpm"]);
    expect(once.startsWith(mine.trimEnd())).toBe(true);
    expect(once).toContain("- use pnpm");
    const twice = applyBlock(once, ["use pnpm", "no force-push"]);
    expect(twice.match(/penny:memory:start/g)).toHaveLength(1);
    expect(twice).toContain("- no force-push");
    expect(applyBlock(twice, ["use pnpm", "no force-push"])).toBe(twice);
  });
  it("gives Cursor rules the frontmatter they need", () => {
    expect(applyBlock("", ["x"], { cursorRule: true })).toMatch(/^---\ndescription: .*\nalwaysApply: true\n---/);
  });
  it("syncs to CLAUDE.md and AGENTS.md, plus the agents in use, and detects drift", () => {
    fs.mkdirSync(path.join(dir, ".cursor"));
    addMemory(dir, "use pnpm");
    const r = syncMemory(dir);
    expect(r.map((x) => x.file)).toEqual(["CLAUDE.md", "AGENTS.md", ".cursor/rules/penny.mdc"]);
    expect(r.every((x) => x.status === "written")).toBe(true);
    expect(syncMemory(dir, { check: true }).every((x) => x.status === "unchanged")).toBe(true);
    addMemory(dir, "no force-push");
    expect(syncMemory(dir, { check: true }).every((x) => x.status === "out-of-date")).toBe(true);
  });
});

describe("usage and limits", () => {
  it("names windows and reset times in plain words", () => {
    expect(windowName(300)).toBe("5-hour limit");
    expect(windowName(10080)).toBe("weekly limit");
    const now = Date.UTC(2026, 0, 1, 12, 0);
    expect(untilReset(now / 1000 + 2 * 3600 + 10 * 60, now)).toBe("resets in 2h 10m");
    expect(describeWindow({ usedPercent: 42.4, windowMinutes: 300, resetsAt: now / 1000 + 600 }, now)).toBe("5-hour limit 42% used, resets in 10m");
  });
  it("rolls sessions up per agent and keeps the newest limit snapshot", () => {
    const s = parseCodexSession(CODEX, "/x/r.jsonl");
    const older = { ...s, limits: { ...s.limits!, at: "2026-01-01", primary: { usedPercent: 5 } } };
    const [u] = summarizeUsage([older, s]);
    expect(u).toMatchObject({ agent: "codex", sessions: 2 });
    expect(u.limits?.primary?.usedPercent).toBe(42.5);
  });
});

describe("Claude Code install", () => {
  it("adds a SessionEnd handoff hook alongside the guard", () => {
    const { settings } = installPenny({}, "penny");
    const hooks = settings.hooks as Record<string, { hooks: { command: string }[] }[]>;
    expect(hooks.SessionEnd[0].hooks[0].command).toBe("penny cc handoff");
    expect(installPenny(settings, "penny").settings).toEqual(settings);
  });
});
