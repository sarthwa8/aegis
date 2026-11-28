// Handoff, pickup, memory and context commands for one project directory.

import fs from "node:fs";
import path from "node:path";
import type { ProjectCommands } from "./commands.js";
import type { AgentSession } from "./session/agentSession.js";
import { formatUSD, resolveRate } from "./cost/pricing.js";
import { latestOpenHandoff, markPickedUp, pickupPrompt, writeHandoff, type HandoffReason } from "./handoff.js";
import { gitSnapshot } from "./git.js";
import { MEMORY_SOFT_LIMIT_CHARS, addMemory, forgetMemory, memorySize, readMemory } from "./memory.js";

export interface ProjectBinding {
  commands: ProjectCommands;
  /** Write a handoff for the current session; returns the file, or undefined if there was nothing to hand off. */
  writeHandoffNow: (reason: HandoffReason, note?: string) => string | undefined;
  /** True once this run has written a handoff for the current session. */
  handedOff: () => boolean;
}

export function bindProject(opts: {
  /** Where handoffs and memory live (the project root, or a temp dir for the demo). */
  dir: string;
  getSession: () => AgentSession;
}): ProjectBinding {
  const { dir } = opts;
  let lastHandoffFor: string | undefined;
  const rel = (f: string) => path.relative(dir, f) || f;

  const writeHandoffNow = (reason: HandoffReason, note?: string): string | undefined => {
    const s = opts.getSession();
    const snap = s.meterSnapshot();
    if (snap.turns === 0 && !note) return undefined;
    const file = writeHandoff(dir, {
      reason,
      task: s.firstUserPrompt(),
      sessionId: s.currentSessionId(),
      model: s.modelName(),
      turns: snap.turns,
      costUsd: s.liveCostUsd(),
      budgetUsd: s.budgetLimitUsd(),
      activity: s.activity(),
      endedAt: new Date(),
      note,
      git: gitSnapshot(dir),
    });
    lastHandoffFor = s.currentSessionId() ?? "session";
    return file;
  };

  const commands: ProjectCommands = {
    handoff(note) {
      const file = writeHandoffNow("manual", note);
      if (!file) return ["Nothing to hand off yet: no turns have run in this session."];
      return [`Handoff written to ${rel(file)}`, "Continue it later, cheaply, with: aegis --pickup  (or /pickup in a new session)"];
    },

    pickup() {
      const h = latestOpenHandoff(dir);
      if (!h) return { lines: ["No open handoff in this project. /handoff writes one."] };
      if (opts.getSession().isHalted()) {
        return { lines: ["The budget is exhausted, so the handoff stays open. Raise it with /budget <usd>, then /pickup."] };
      }
      const text = fs.readFileSync(h.file, "utf8");
      markPickedUp(h.file);
      return { lines: [`Picking up: ${h.title}  (${rel(h.file)})`], prompt: pickupPrompt(text) };
    },

    remember(note) {
      const notes = addMemory(dir, note);
      const lines = [`Saved. ${notes.length} note${notes.length === 1 ? "" : "s"} in project memory; they apply from the next session here.`];
      if (memorySize(notes) > MEMORY_SOFT_LIMIT_CHARS) {
        lines.push("Memory is getting long, and every request pays to read it. /memory and /forget <n> to trim.");
      }
      return lines;
    },

    memory() {
      const notes = readMemory(dir);
      if (notes.length === 0) return ["No project memory yet. /remember <note> adds a note every future session will follow."];
      return ["Project memory:", ...notes.map((n, i) => `  ${i + 1}. ${n}`), "/forget <n> removes one."];
    },

    forget(n) {
      const removed = forgetMemory(dir, n);
      return [removed ? `Forgot: ${removed}` : `No note ${n}. See /memory.`];
    },

    context() {
      const s = opts.getSession();
      const ctx = s.activity().contextTokens;
      if (!ctx) return ["No requests yet, so there's no context size to report."];
      const rate = resolveRate(s.modelName());
      const lines = [`Context: ${Math.round(ctx / 1000)}k tokens. Every request re-reads all of it.`];
      if (rate) {
        lines.push(
          `  from the prompt cache: ~${formatUSD((ctx / 1e6) * rate.cacheRead)} per request`,
          `  if the cache has expired: ~${formatUSD((ctx / 1e6) * rate.in)} per request`,
        );
      }
      lines.push("To start lean: /handoff, then /pickup in a new session.");
      return lines;
    },
  };

  return {
    commands,
    writeHandoffNow,
    handedOff: () => lastHandoffFor !== undefined && lastHandoffFor === (opts.getSession().currentSessionId() ?? "session"),
  };
}
