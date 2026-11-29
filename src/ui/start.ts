// REPL entry point: wires the AgentSession to the Ink App, handles session
// persistence, ledger writes, the resume flow, and a clean exit.

import fs from "node:fs";
import React from "react";
import { render } from "ink";
import { AgentSession, type Effort, type SessionLike } from "../session/agentSession.js";
import { gitBranch } from "../git.js";
import { App, setSessionLister } from "./App.js";
import {
  upsertSession,
  sessionsForCwd,
  mostRecentSession,
  clearInterrupted,
  interruptedSessions,
  markInterrupted,
} from "../session/store.js";
import { installCrashSafety } from "../session/crashSafety.js";
import { appendRecord, readRecords, sessionSpend, todaySpend } from "../cost/ledger.js";
import { LEDGER_FILE } from "../config/paths.js";
import { formatUSD, isUnpriced } from "../cost/pricing.js";
import type { LedgerRecord } from "../cost/ledger.js";
import { bindProject } from "../projectCommands.js";
import { latestOpenHandoff } from "../handoff.js";
import { memoryPrompt, readMemory } from "../memory.js";
import os from "node:os";
import path from "node:path";
import type { SDKMessage } from "@anthropic-ai/claude-agent-sdk";

export interface ReplOptions {
  model: string;
  cwd: string;
  budgetUsd?: number;
  continueRecent: boolean;
  resumeSessionId?: string;
  debugJsonFile?: string;
  /** Start by continuing the latest open handoff. */
  pickup?: boolean;
  /** Start in plan mode: investigate read-only, then approve a priced plan. */
  plan?: boolean;
  effort?: Effort;
}

export function hasCredentials(): boolean {
  return Boolean(
    process.env.ANTHROPIC_API_KEY ||
      process.env.ANTHROPIC_AUTH_TOKEN ||
      process.env.CLAUDE_CODE_USE_BEDROCK ||
      process.env.CLAUDE_CODE_USE_ANTHROPIC_AWS ||
      process.env.CLAUDE_CODE_USE_VERTEX ||
      process.env.CLAUDE_CODE_USE_FOUNDRY,
  );
}

function requireTty(): boolean {
  if (process.stdin.isTTY) return true;
  console.error('Interactive mode needs a terminal. For scripts and CI, use: penny -p "<prompt>"');
  process.exitCode = 1;
  return false;
}

export async function startRepl(opts: ReplOptions): Promise<void> {
  if (!hasCredentials()) {
    printOnboarding();
    process.exitCode = 1;
    return;
  }
  if (!requireTty()) return;

  const ledgerRecords = readRecords(LEDGER_FILE);
  const todayAtStart = todaySpend(ledgerRecords);

  // Resolve which session to resume, if any.
  let resumeId = opts.resumeSessionId;
  if (!resumeId && opts.continueRecent) {
    resumeId = mostRecentSession(opts.cwd)?.sessionId;
    if (!resumeId) console.error("No earlier session in this directory — starting a new one.");
  }
  const carriedOver = resumeId ? sessionSpend(ledgerRecords, resumeId) : 0;

  // Recovery: if the user isn't already resuming and a prior session in this
  // directory was killed mid-turn, surface it as a startup hint.
  const initialNotices: string[] = [];
  if (isUnpriced(opts.model)) {
    initialNotices.push(`No local price for ${opts.model}: the meter shows it as unpriced until the engine reports a cost.`);
  }
  if (!resumeId) {
    const stranded = interruptedSessions(opts.cwd);
    if (stranded.length > 0) {
      initialNotices.push(
        `${stranded.length} session${stranded.length === 1 ? "" : "s"} here ended mid-task — /resume to pick one up.`,
      );
    }
  }
  if (resumeId) clearInterrupted(resumeId);
  const openHandoff = latestOpenHandoff(opts.cwd);
  if (openHandoff && !resumeId && !opts.pickup) {
    initialNotices.push(`Open handoff: "${openHandoff.title}". /pickup continues it in a fresh, cheaper session.`);
  }
  if (opts.pickup && !openHandoff) {
    initialNotices.push("No open handoff in this project, so there's nothing to pick up. Starting a normal session.");
  }
  const memory = readMemory(opts.cwd);
  const systemPromptAppend = memoryPrompt(memory);

  const debugStream = opts.debugJsonFile
    ? fs.createWriteStream(opts.debugJsonFile, { flags: "a" })
    : undefined;

  const startedAt = new Date().toISOString();
  const branch = gitBranch(opts.cwd);
  const buildSession = (resume?: string, carried = 0): AgentSession => {
    const s = new AgentSession({
      model: opts.model,
      cwd: opts.cwd,
      budgetUsd: opts.budgetUsd,
      carriedOverUsd: carried,
      resumeSessionId: resume,
      settingSources: ["project"],
      systemPromptAppend,
      mode: opts.plan ? "plan" : "default",
      effort: opts.effort,
      onLedgerRecord: (rec: LedgerRecord) => {
        appendRecord(LEDGER_FILE, rec);
        upsertSession({
          sessionId: rec.sessionId,
          cwd: opts.cwd,
          firstPrompt: s.firstUserPrompt() || "(session)",
          model: rec.model,
          startedAt,
          lastActive: new Date().toISOString(),
          branch,
        });
      },
      onRawMessage: debugStream ? (m: SDKMessage) => debugStream.write(JSON.stringify(m) + "\n") : undefined,
    });
    return s;
  };

  let session = buildSession(resumeId, carriedOver);

  setSessionLister(() =>
    sessionsForCwd(opts.cwd).map((s) => ({
      sessionId: s.sessionId,
      firstPrompt: s.firstPrompt,
      lastActive: s.lastActive,
    })),
  );

  session.start();
  const project = bindProject({ dir: opts.cwd, getSession: () => session });
  const pickup = opts.pickup && openHandoff ? project.commands.pickup() : undefined;
  if (pickup) initialNotices.push(...pickup.lines);
  if (memory.length) initialNotices.push(`Project memory: ${memory.length} note${memory.length === 1 ? "" : "s"} loaded (/memory).`);

  // Crash-safety: mark the session interrupted if we die mid-turn, and flush
  // the debug stream. getSessionId/isBusy read the *current* session closure.
  installCrashSafety({
    getSessionId: () => session.currentSessionId(),
    isBusy: () => session.isBusy(),
    flush: () => debugStream?.end(),
  });

  const element = () =>
    React.createElement(App, {
      session,
      model: opts.model,
      cwd: opts.cwd,
      todayCostAtStart: todayAtStart,
      onResume,
      initialNotices,
      project: project.commands,
      onBudgetHalted: () => {
        const file = project.writeHandoffNow("budget");
        return file
          ? [`Handoff written to ${path.relative(opts.cwd, file)}. Next time: penny pickup`]
          : [];
      },
      initialPrompt: pickup?.prompt ? { label: "(continuing the latest handoff)", text: pickup.prompt } : undefined,
    });

  // Swap to a resumed session: dispose the current one, rebuild against the
  // chosen id, and re-render App with the new session (its effect re-subscribes).
  const onResume = (sessionId: string) => {
    void session.dispose().then(() => {
      const carried = sessionSpend(readRecords(LEDGER_FILE), sessionId);
      session = buildSession(sessionId, carried);
      session.start();
      clearInterrupted(sessionId);
      app.rerender(element());
    });
  };

  const app = render(element());
  await app.waitUntilExit();
  // Ctrl+C or /quit: mark an in-flight turn, stop the engine, then report.
  const id = session.currentSessionId();
  if (session.isBusy() && id) markInterrupted(id);
  await session.dispose();
  debugStream?.end();
  // The agent changed files and nobody wrote a handoff: leave one behind.
  let exitHandoff: string | undefined;
  if (!project.handedOff() && session.activity().filesChanged.length > 0) {
    exitHandoff = project.writeHandoffNow("exit");
  }
  printExitSummary(session, opts.model, exitHandoff && path.relative(opts.cwd, exitHandoff));
  process.exit(0);
}

export async function startDemo(opts: { cwd: string; stepDelayMs?: number }): Promise<void> {
  if (!requireTty()) return;
  const { DemoSession, DEMO_MODEL } = await import("../demo/demoSession.js");
  const session = new DemoSession({ cwd: opts.cwd, stepDelayMs: opts.stepDelayMs });
  session.start();
  // The demo never writes into your project: its handoffs go to a temp folder.
  const demoDir = fs.mkdtempSync(path.join(os.tmpdir(), "penny-demo-"));
  const project = bindProject({ dir: demoDir, getSession: () => session });
  const app = render(
    React.createElement(App, {
      session,
      model: DEMO_MODEL,
      cwd: opts.cwd,
      todayCostAtStart: 0,
      onResume: () => {},
      demo: true,
      project: project.commands,
      onBudgetHalted: () => {
        const file = project.writeHandoffNow("budget");
        return file ? [`Handoff written to ${path.relative(demoDir, file)} (demo: in a temp folder). Next time: penny pickup`] : [];
      },
    }),
  );
  await app.waitUntilExit();
  await session.dispose();
  console.log(
    [
      "",
      "  That was a scripted demo — nothing was sent to an API or billed.",
      "  To run Penny on your own code:",
      "",
      "    export ANTHROPIC_API_KEY=sk-ant-...      # console.anthropic.com/settings/keys",
      "    penny agent --budget 1",
      "",
    ].join("\n"),
  );
  process.exit(0);
}

function printExitSummary(session: SessionLike, model: string, handoffPath?: string): void {
  const snap = session.meterSnapshot();
  const id = session.currentSessionId();
  if (snap.turns === 0 && !id) return;
  const cost = isUnpriced(model) && snap.sessionCostUsd === 0 ? "unpriced" : formatUSD(session.liveCostUsd());
  const lines = ["", `  Session ${cost} · ${snap.turns} turn${snap.turns === 1 ? "" : "s"} · ${model}`];
  if (handoffPath) lines.push(`  Handoff: ${handoffPath}  ·  continue with: penny pickup`);
  if (id) lines.push(`  Resume with full context: penny agent --resume ${id}`);
  console.log(lines.join("\n") + "\n");
}

function printOnboarding(): void {
  const lines = [
    "",
    "  Penny — a budget-governed coding agent. Powered by Claude.",
    "",
    "  No API credentials found. To get started:",
    "",
    "    1. Create a key at https://console.anthropic.com/settings/keys",
    "    2. export ANTHROPIC_API_KEY=sk-ant-...",
    "    3. Run `penny agent --budget 1` (a $1 cap for the session).",
    "",
    "  Want to see it first? `penny demo` runs a scripted session with no key and no cost.",
    "",
    "  Amazon Bedrock, Google Vertex AI and Microsoft Foundry work too:",
    "  set CLAUDE_CODE_USE_BEDROCK=1, CLAUDE_CODE_USE_VERTEX=1 or CLAUDE_CODE_USE_FOUNDRY=1.",
    "",
  ];
  console.log(lines.join("\n"));
}
