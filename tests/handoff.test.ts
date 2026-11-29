import { afterEach, beforeEach, describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { ActivityTracker } from "../src/session/activity.js";
import {
  buildHandoff,
  latestOpenHandoff,
  listHandoffs,
  markPickedUp,
  pickupPrompt,
  writeHandoff,
  type HandoffInput,
} from "../src/handoff.js";
import { addMemory, forgetMemory, memoryPrompt, readMemory } from "../src/memory.js";

let dir: string;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "penny-handoff-"));
});
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

describe("ActivityTracker", () => {
  it("tracks changed and read files, commands and the agent's latest words", () => {
    const t = new ActivityTracker();
    t.recordToolUse("1", "Read", { file_path: "src/a.ts" });
    t.recordToolUse("2", "Edit", { file_path: "src/a.ts", old_string: "x", new_string: "y" });
    t.recordToolUse("3", "Read", { file_path: "src/b.ts" });
    t.recordToolUse("4", "Bash", { command: "npm test" });
    t.recordText("All green.");
    const s = t.snapshot();
    expect(s.filesChanged).toEqual(["src/a.ts"]);
    expect(s.filesRead).toEqual(["src/b.ts"]); // a.ts is listed as changed, not read
    expect(s.commands).toEqual(["npm test"]);
    expect(s.toolCounts).toEqual({ Read: 2, Edit: 1, Bash: 1 });
    expect(s.lastAgentText).toBe("All green.");
  });

  it("drops a denied call so a handoff never claims a change that didn't happen", () => {
    const t = new ActivityTracker();
    t.recordToolUse("e1", "Write", { file_path: "secrets.env" });
    t.recordToolUse("b1", "Bash", { command: "rm -rf build" });
    t.recordDenied("e1");
    t.recordDenied("b1");
    const s = t.snapshot();
    expect(s.filesChanged).toEqual([]);
    expect(s.commands).toEqual([]);
    expect(s.toolCounts).toEqual({});
  });

  it("reports context as everything the model read on the latest request", () => {
    const t = new ActivityTracker();
    t.recordUsage({ inputTokens: 1_000, outputTokens: 500, cacheReadTokens: 40_000, cacheWriteTokens: 2_000 });
    expect(t.snapshot().contextTokens).toBe(43_000);
  });
});

function input(over: Partial<HandoffInput> = {}): HandoffInput {
  const t = new ActivityTracker();
  t.recordToolUse("1", "Edit", { file_path: "tests/auth/login.test.ts" });
  t.recordToolUse("2", "Bash", { command: "npm test -- tests/auth" });
  t.recordText("Done: fixed the race.\nNot done: signup.test.ts.");
  return {
    reason: "budget",
    task: "fix the flaky login test",
    sessionId: "sess-abc123",
    model: "claude-opus-5-5",
    turns: 3,
    costUsd: 0.279,
    budgetUsd: 0.25,
    activity: t.snapshot(),
    endedAt: new Date("2026-11-29T10:00:00Z"),
    ...over,
  };
}

describe("handoff notes", () => {
  it("say why the session stopped, what it cost, and what's left", () => {
    const md = buildHandoff(input());
    expect(md).toContain("# Handoff: fix the flaky login test");
    expect(md).toContain("the budget ran out");
    expect(md).toContain("$0.2790 of a $0.2500 budget over 3 turns");
    expect(md).toContain("> Not done: signup.test.ts.");
    expect(md).toContain("- `tests/auth/login.test.ts`");
    expect(md).toContain("- `npm test -- tests/auth`");
    expect(md).toContain("penny agent --resume sess-abc123");
  });

  it("include a note from the developer when given one", () => {
    expect(buildHandoff(input({ reason: "manual", note: "ask Priya about the session store" }))).toContain(
      "ask Priya about the session store",
    );
  });

  it("are found newest-open-first and can be marked picked up", () => {
    const first = writeHandoff(dir, input({ endedAt: new Date("2026-11-28T10:00:00Z") }));
    const second = writeHandoff(dir, input({ task: "second task", endedAt: new Date("2026-11-29T10:00:00Z") }));
    fs.utimesSync(first, new Date("2026-11-28T10:00:00Z"), new Date("2026-11-28T10:00:00Z"));
    expect(latestOpenHandoff(dir)?.file).toBe(second);
    markPickedUp(second);
    expect(latestOpenHandoff(dir)?.file).toBe(first);
    expect(listHandoffs(dir).map((h) => h.open)).toEqual([false, true]);
  });

  it("never overwrite each other within the same minute", () => {
    const a = writeHandoff(dir, input());
    const b = writeHandoff(dir, input());
    expect(a).not.toBe(b);
  });

  it("become a pickup prompt that tells the agent to re-check the current state", () => {
    const prompt = pickupPrompt(buildHandoff(input()));
    expect(prompt).toMatch(/check the current state/);
    expect(prompt).toContain("<handoff>");
    expect(prompt).not.toContain("penny:handoff status");
  });
});

describe("project memory", () => {
  it("adds, lists, dedupes and forgets notes", () => {
    addMemory(dir, "use pnpm, never npm");
    addMemory(dir, "  use   pnpm, never npm "); // duplicate after normalizing
    addMemory(dir, "never edit generated/");
    expect(readMemory(dir)).toEqual(["use pnpm, never npm", "never edit generated/"]);
    expect(forgetMemory(dir, 1)).toBe("use pnpm, never npm");
    expect(forgetMemory(dir, 9)).toBeUndefined();
    expect(readMemory(dir)).toEqual(["never edit generated/"]);
  });

  it("survives hand edits to the file", () => {
    fs.mkdirSync(path.join(dir, ".penny"), { recursive: true });
    fs.writeFileSync(path.join(dir, ".penny", "memory.md"), "# My notes\n\n- one\nsome prose\n- two\n");
    expect(readMemory(dir)).toEqual(["one", "two"]);
  });

  it("renders a system-prompt section only when there are notes", () => {
    expect(memoryPrompt([])).toBeUndefined();
    expect(memoryPrompt(["use pnpm"])).toContain("- use pnpm");
  });
});

describe("status line fitting", async () => {
  const { fitSegments } = await import("../src/ui/StatusLine.js");
  const segs = [
    { text: "claude-opus-5-5", priority: 3 },
    { text: "acme-api", priority: 1 },
    { text: "$0.2790 session", priority: 10 },
    { text: "$0.2790 today", priority: 2 },
    { text: "ctx 31k", priority: 4 },
    { text: "▓▓▓▓▓▓▓▓ 112% of $0.25 · halted", priority: 9 },
  ];

  it("keeps everything when there is room", () => {
    expect(fitSegments(segs, 200)).toHaveLength(6);
  });

  it("drops the folder, then today's total, then the model, but never cost or budget", () => {
    const kept = fitSegments(segs, 70, 9).map((s) => s.text);
    expect(kept).toContain("$0.2790 session");
    expect(kept.some((t) => t.includes("halted"))).toBe(true);
    expect(kept).not.toContain("acme-api");
    const narrow = fitSegments(segs, 64, 9).map((s) => s.text);
    expect(narrow).toEqual(["$0.2790 session", "▓▓▓▓▓▓▓▓ 112% of $0.25 · halted"]);
  });
});
