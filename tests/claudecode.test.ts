import { describe, expect, it } from "vitest";
import { mergeSummaries, summarizeTranscript } from "../src/claudecode/transcript.js";
import { guardDecision, hookOutput, renderStatusLine } from "../src/claudecode/guard.js";
import { pennyInstalled, installPenny, uninstallPenny } from "../src/claudecode/settings.js";
import { buildCcSpend } from "../src/claudecode/commands.js";

// Shapes match Claude Code's transcript lines (keys verified against a real file).
const line = (o: Record<string, unknown>) => JSON.stringify(o);
const assistant = (id: string, usage: Record<string, number>, extra: Record<string, unknown> = {}) =>
  line({
    type: "assistant",
    sessionId: "s1",
    cwd: "/work/api",
    gitBranch: "fix/login",
    timestamp: "2026-11-20T10:00:00.000Z",
    isSidechain: false,
    message: { id, model: "claude-opus-5-5", role: "assistant", content: [], usage },
    ...extra,
  });
const user = (content: unknown, extra: Record<string, unknown> = {}) =>
  line({ type: "user", sessionId: "s1", timestamp: "2026-11-20T09:59:00.000Z", message: { role: "user", content }, ...extra });

const TRANSCRIPT = [
  line({ type: "queue-operation", operation: "enqueue" }),
  user("<command-name>/model</command-name>"),
  user("fix the flaky login test"),
  // One API response delivered as two lines with identical usage → counted once.
  assistant("msg_a", { input_tokens: 1_000, output_tokens: 200, cache_read_input_tokens: 10_000, cache_creation_input_tokens: 2_000 }),
  assistant("msg_a", { input_tokens: 1_000, output_tokens: 200, cache_read_input_tokens: 10_000, cache_creation_input_tokens: 2_000 }),
  user([{ type: "tool_result", tool_use_id: "t1", content: "ok" }]),
  assistant("msg_b", { input_tokens: 500, output_tokens: 100, cache_read_input_tokens: 13_000, cache_creation_input_tokens: 0 }),
  // A subagent's work costs money but isn't the main conversation's context.
  assistant("msg_c", { input_tokens: 90_000, output_tokens: 0 }, { isSidechain: true, timestamp: "2026-11-20T10:05:00.000Z" }),
  '{"type":"assistant","message":{"id":"msg_torn"', // torn last line while still writing
].join("\n");

describe("Claude Code transcript pricing", () => {
  const s = summarizeTranscript(TRANSCRIPT);

  it("prices each API response once at Penny's rates", () => {
    // opus-5-5: $4 in, $20 out, $0.20 cache read, $5 cache write per MTok
    const a = (1_000 * 4 + 200 * 20 + 10_000 * 0.2 + 2_000 * 5) / 1e6;
    const b = (500 * 4 + 100 * 20 + 13_000 * 0.2) / 1e6;
    const c = (90_000 * 4) / 1e6;
    expect(s.costUsd).toBeCloseTo(a + b + c, 10);
    expect(s.responses).toBe(3);
  });

  it("finds the real first prompt, skipping slash-command plumbing and tool results", () => {
    expect(s.firstPrompt).toBe("fix the flaky login test");
    expect(s.prompts).toBe(1);
  });

  it("reports the main conversation's context, not a subagent's", () => {
    expect(s.contextTokens).toBe(500 + 13_000);
  });

  it("keeps session, project and branch", () => {
    expect(s).toMatchObject({ sessionId: "s1", cwd: "/work/api", gitBranch: "fix/login" });
  });

  it("never counts a response twice across files", () => {
    const seen = new Set<string>();
    const main = summarizeTranscript(TRANSCRIPT, seen);
    const dup = summarizeTranscript(assistant("msg_a", { input_tokens: 1_000, output_tokens: 200 }), seen);
    expect(dup.costUsd).toBe(0);
    expect(mergeSummaries([main, dup]).costUsd).toBeCloseTo(main.costUsd, 12);
  });

  it("flags models it can't price instead of guessing", () => {
    const t = summarizeTranscript(line({ type: "assistant", message: { id: "x", model: "mystery-1", usage: { input_tokens: 10, output_tokens: 10 } } }));
    expect(t.unpricedModels).toEqual(["mystery-1"]);
    expect(t.costUsd).toBe(0);
  });
});

describe("Claude Code budget guard", () => {
  it("allows everything without a budget", () => {
    expect(guardDecision(99, undefined, false)).toEqual({ kind: "allow" });
  });

  it("warns once at 80%, then stays quiet", () => {
    expect(guardDecision(1.6, 2, false).kind).toBe("warn");
    expect(guardDecision(1.7, 2, true).kind).toBe("allow");
  });

  it("denies tools at the cap with a wrap-up instruction the model can act on", () => {
    const d = guardDecision(2.01, 2, true);
    expect(d.kind).toBe("deny");
    const out = hookOutput(d) as { hookSpecificOutput: Record<string, string> };
    expect(out.hookSpecificOutput).toMatchObject({ hookEventName: "PreToolUse", permissionDecision: "deny" });
    expect(out.hookSpecificOutput.permissionDecisionReason).toMatch(/summarize what is done and what remains/);
  });

  it("prints nothing when allowing, so Claude Code proceeds normally", () => {
    expect(hookOutput({ kind: "allow" })).toBeUndefined();
  });

  it("renders a status line with the budget state", () => {
    const text = renderStatusLine({ costUsd: 2.5, contextTokens: 84_000, unpricedModels: [] }, 2, { color: false });
    expect(text).toBe("◆ penny · $2.50 session · ctx 84k · ▓▓▓▓▓▓▓▓ 125% of $2.00 · tools blocked");
  });
});

describe("installing into Claude Code settings", () => {
  const theirs = {
    model: "opus",
    hooks: { PreToolUse: [{ matcher: "Bash", hooks: [{ type: "command", command: "./lint-guard.sh" }] }], Stop: [{ hooks: [{ type: "command", command: "say done" }] }] },
  };

  it("adds the status line and guard while keeping the user's own hooks", () => {
    const { settings, statusLine, guard } = installPenny(theirs, "penny");
    expect(statusLine).toBe("installed");
    expect(guard).toBe("installed");
    expect(settings.model).toBe("opus");
    const pre = (settings.hooks as Record<string, { hooks: { command: string }[] }[]>).PreToolUse;
    expect(pre.flatMap((m) => m.hooks.map((h) => h.command))).toEqual(["./lint-guard.sh", "penny cc guard"]);
    expect((settings.hooks as Record<string, unknown>).Stop).toEqual(theirs.hooks.Stop);
    expect(pennyInstalled(settings)).toEqual({ statusLine: true, guard: true });
  });

  it("is idempotent", () => {
    const once = installPenny(theirs, "penny").settings;
    const twice = installPenny(once, "penny");
    expect(twice.settings).toEqual(once);
    expect(twice.guard).toBe("already");
  });

  it("leaves an existing status line alone unless forced", () => {
    const withLine = { statusLine: { type: "command", command: "~/my-line.sh" } };
    expect(installPenny(withLine, "penny").statusLine).toBe("kept-existing");
    expect(installPenny(withLine, "penny").settings.statusLine).toEqual(withLine.statusLine);
    expect(installPenny(withLine, "penny", { force: true }).statusLine).toBe("installed");
  });

  it("uninstalls cleanly back to the user's settings", () => {
    const { settings } = installPenny(theirs, "penny");
    const { settings: after, removed } = uninstallPenny(settings);
    expect(removed).toEqual(["status line", "handoff hook", "budget guard hook"]);
    expect(after).toEqual(theirs);
  });
});

describe("Claude Code spend report", () => {
  it("rolls sessions up by project, model and day", () => {
    const a = summarizeTranscript(TRANSCRIPT);
    const b = { ...summarizeTranscript(TRANSCRIPT.replace(/"s1"/g, '"s2"').replace(/\/work\/api/g, "/work/web")) };
    b.lastAt = new Date().toISOString();
    a.lastAt = new Date().toISOString();
    const r = buildCcSpend([a, b], 30);
    expect(r.sessions).toBe(2);
    expect(r.totalUsd).toBeCloseTo(a.costUsd + b.costUsd, 10);
    expect(r.byProject.map((p) => p.key).sort()).toEqual(["/work/api", "/work/web"]);
    expect(r.byModel[0].key).toBe("claude-opus-5-5");
  });
});
