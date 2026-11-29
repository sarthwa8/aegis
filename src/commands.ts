// Client-side slash commands, intercepted before anything reaches the SDK.
// A command returns lines to print in the transcript (or performs a side effect
// via the provided context).

import { formatUSD } from "./cost/pricing.js";
import { PENNY_NAME, PENNY_VERSION } from "./version.js";

export interface CommandContext {
  setModel: (model: string) => Promise<void>;
  getModel: () => string;
  setBudget: (usd: number) => void;
  costSnapshot: () => { sessionCostUsd: number; turns: number };
  budgetLine: () => string | undefined;
  clear: () => void;
  listSessions: () => { sessionId: string; firstPrompt: string; lastActive: string }[];
  resume: (sessionId: string) => void;
  quit: () => void;
  /** Project features; absent in contexts that can't write to the project. */
  project?: ProjectCommands;
  undo?: () => Promise<string>;
  effort?: { get: () => string | undefined; set: (level: string) => Promise<void> };
  mode?: { get: () => string; set: (mode: "default" | "plan" | "acceptEdits") => Promise<void> };
  setLoopGuard?: (on: boolean) => void;
}

const EFFORTS = ["low", "medium", "high", "xhigh", "max"];

export interface ProjectCommands {
  handoff: (note?: string) => string[];
  pickup: () => { lines: string[]; prompt?: string };
  remember: (note: string) => string[];
  memory: () => string[];
  forget: (n: number) => string[];
  context: () => string[];
}

export interface CommandResult {
  lines: string[];
  handled: boolean;
  /** A prompt to send to the agent as if the user typed it. */
  send?: string;
}

const HELP = [
  `${PENNY_NAME} v${PENNY_VERSION} — Powered by Claude`,
  "",
  "  /help              show this help",
  "  /model [name]      show or switch the model",
  "  /cost              show session spend",
  "  /budget <usd>      set or raise the session budget",
  "  /context           context size and what each request costs to re-read it",
  "  /effort [level]    low · medium · high · xhigh · max — trade depth for cost",
  "  /plan [off]        plan first: the agent investigates read-only, then shows a plan and its price",
  "  /undo              restore the files the agent changed since your last prompt",
  "  /loopguard on|off  pause the agent when it keeps retrying the same failing step",
  "",
  "  /handoff [note]    write a handoff note: what's done, what's left, files changed",
  "  /pickup            continue the latest handoff in this session (cheaper than /resume)",
  "  /remember <note>   save a note every future session in this project will follow",
  "  /memory            list saved notes  ·  /forget <n> removes one",
  "",
  "  /resume [n]        list recent sessions, or resume the n-th with full context",
  "  /clear             clear the screen (the agent keeps its context)",
  "  /quit              exit",
  "",
  "  Esc                interrupt the agent mid-turn",
  "  Ctrl+C             exit (prints the session cost and how to resume)",
];

export async function runCommand(input: string, ctx: CommandContext): Promise<CommandResult> {
  if (!input.startsWith("/")) return { lines: [], handled: false };
  const [cmd, ...rest] = input.slice(1).trim().split(/\s+/);
  const arg = rest.join(" ");

  switch (cmd) {
    case "help":
      return { lines: HELP, handled: true };

    case "model":
      if (!arg) return { lines: [`Model: ${ctx.getModel()}`], handled: true };
      await ctx.setModel(arg);
      return { lines: [`Model switched to ${arg}`], handled: true };

    case "cost": {
      const snap = ctx.costSnapshot();
      const lines = [`Session: ${formatUSD(snap.sessionCostUsd)} across ${snap.turns} turn${snap.turns === 1 ? "" : "s"}`];
      const budget = ctx.budgetLine();
      if (budget) lines.push(budget);
      return { lines, handled: true };
    }

    case "budget": {
      const usd = parseFloat(arg);
      if (!(usd > 0)) return { lines: ["Usage: /budget <usd>  (e.g. /budget 1.50)"], handled: true };
      ctx.setBudget(usd);
      return { lines: [`Budget set to ${formatUSD(usd)}`], handled: true };
    }

    case "clear":
      ctx.clear();
      return { lines: ["Screen cleared. The agent still has its context; /handoff then /pickup starts lean."], handled: true };

    case "resume": {
      const sessions = ctx.listSessions();
      if (sessions.length === 0) return { lines: ["No prior sessions in this directory."], handled: true };
      if (!arg) {
        const lines = ["Recent sessions:"];
        sessions.slice(0, 9).forEach((s, i) => {
          lines.push(`  ${i + 1}. ${s.firstPrompt.slice(0, 60)}  (${new Date(s.lastActive).toLocaleString()})`);
        });
        lines.push("Use /resume <n> to resume one.");
        return { lines, handled: true };
      }
      const n = parseInt(arg, 10);
      const target = sessions[n - 1];
      if (!target) return { lines: [`No session ${n}.`], handled: true };
      ctx.resume(target.sessionId);
      return { lines: [`Resuming session from ${new Date(target.lastActive).toLocaleString()}…`], handled: true };
    }

    case "handoff":
      return project(ctx, (p) => p.handoff(arg || undefined));
    case "pickup": {
      if (!ctx.project) return { lines: ["Not available here."], handled: true };
      const r = ctx.project.pickup();
      return { lines: r.lines, handled: true, send: r.prompt };
    }
    case "remember":
      if (!arg) return { lines: ['Usage: /remember <note>   e.g. /remember use pnpm, never npm'], handled: true };
      return project(ctx, (p) => p.remember(arg));
    case "memory":
      return project(ctx, (p) => p.memory());
    case "forget": {
      const n = parseInt(arg, 10);
      if (!(n > 0)) return { lines: ["Usage: /forget <n>   (see /memory for numbers)"], handled: true };
      return project(ctx, (p) => p.forget(n));
    }
    case "context":
      return project(ctx, (p) => p.context());

    case "undo":
      if (!ctx.undo) return { lines: ["Not available here."], handled: true };
      return { lines: [await ctx.undo()], handled: true };

    case "effort": {
      if (!ctx.effort) return { lines: ["Not available here."], handled: true };
      if (!arg) return { lines: [`Effort: ${ctx.effort.get() ?? "model default"}. Options: ${EFFORTS.join(", ")}. Lower is cheaper and faster.`], handled: true };
      if (!EFFORTS.includes(arg)) return { lines: [`Unknown effort "${arg}". Options: ${EFFORTS.join(", ")}.`], handled: true };
      await ctx.effort.set(arg);
      return { lines: [`Effort set to ${arg}.`], handled: true };
    }

    case "plan": {
      if (!ctx.mode) return { lines: ["Not available here."], handled: true };
      if (arg === "off") {
        await ctx.mode.set("default");
        return { lines: ["Plan mode off: the agent can edit again (asking first)."], handled: true };
      }
      await ctx.mode.set("plan");
      return { lines: ["Plan mode on: the agent investigates read-only, then proposes a plan with an estimated cost for you to approve."], handled: true };
    }

    case "loopguard": {
      if (!ctx.setLoopGuard) return { lines: ["Not available here."], handled: true };
      const on = arg !== "off";
      ctx.setLoopGuard(on);
      return { lines: [on ? "Loop guard on." : "Loop guard off: the agent can retry as often as it likes."], handled: true };
    }

    case "quit":
    case "exit":
      ctx.quit();
      return { lines: [], handled: true };

    default:
      return { lines: [`Unknown command: /${cmd}. Try /help.`], handled: true };
  }
}

function project(ctx: CommandContext, fn: (p: ProjectCommands) => string[]): CommandResult {
  if (!ctx.project) return { lines: ["Not available here."], handled: true };
  return { lines: fn(ctx.project), handled: true };
}
