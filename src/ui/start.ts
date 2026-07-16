// REPL entry point: wires the AgentSession to the Ink App, handles session
// persistence, ledger writes, and the resume flow.

import fs from "node:fs";
import React from "react";
import { render } from "ink";
import { AgentSession } from "../session/agentSession.js";
import { App, setSessionLister } from "./App.js";
import {
  upsertSession,
  sessionsForCwd,
  mostRecentSession,
  clearInterrupted,
  interruptedSessions,
} from "../session/store.js";
import { installCrashSafety } from "../session/crashSafety.js";
import { appendRecord, readRecords, sessionSpend, todaySpend } from "../cost/ledger.js";
import { LEDGER_FILE } from "../config/paths.js";
import type { LedgerRecord } from "../cost/ledger.js";
import type { SDKMessage } from "@anthropic-ai/claude-agent-sdk";

export interface ReplOptions {
  model: string;
  cwd: string;
  budgetUsd?: number;
  continueRecent: boolean;
  resumeSessionId?: string;
  debugJsonFile?: string;
}

export async function startRepl(opts: ReplOptions): Promise<void> {
  const hasAuth =
    process.env.ANTHROPIC_API_KEY ||
    process.env.ANTHROPIC_AUTH_TOKEN ||
    process.env.CLAUDE_CODE_USE_BEDROCK ||
    process.env.CLAUDE_CODE_USE_ANTHROPIC_AWS ||
    process.env.CLAUDE_CODE_USE_VERTEX ||
    process.env.CLAUDE_CODE_USE_FOUNDRY;
  if (!hasAuth) {
    printOnboarding();
    return;
  }
  if (!process.stdin.isTTY) {
    console.error("Interactive mode needs a terminal. For scripts, use: aegis -p \"<prompt>\"");
    process.exitCode = 1;
    return;
  }

  const ledgerRecords = readRecords(LEDGER_FILE);
  const todayAtStart = todaySpend(ledgerRecords);

  // Resolve which session to resume, if any.
  let resumeId = opts.resumeSessionId;
  if (!resumeId && opts.continueRecent) {
    resumeId = mostRecentSession(opts.cwd)?.sessionId;
  }
  const carriedOver = resumeId ? sessionSpend(ledgerRecords, resumeId) : 0;

  // Recovery: if the user isn't already resuming and a prior session in this
  // directory was killed mid-turn, surface it as a startup hint.
  const initialNotices: string[] = [];
  if (!resumeId) {
    const stranded = interruptedSessions(opts.cwd);
    if (stranded.length > 0) {
      initialNotices.push(
        `${stranded.length} session${stranded.length === 1 ? "" : "s"} here ended mid-task — /resume to pick one up.`,
      );
    }
  }
  if (resumeId) clearInterrupted(resumeId);

  const debugStream = opts.debugJsonFile
    ? fs.createWriteStream(opts.debugJsonFile, { flags: "a" })
    : undefined;

  const buildSession = (resume?: string, carried = 0): AgentSession => {
    const s = new AgentSession({
      model: opts.model,
      cwd: opts.cwd,
      budgetUsd: opts.budgetUsd,
      carriedOverUsd: carried,
      resumeSessionId: resume,
      settingSources: ["project"],
      onLedgerRecord: (rec: LedgerRecord) => {
        appendRecord(LEDGER_FILE, rec);
        upsertSession({
          sessionId: rec.sessionId,
          cwd: opts.cwd,
          firstPrompt: s.firstUserPrompt() || "(session)",
          model: rec.model,
          startedAt: new Date().toISOString(),
          lastActive: new Date().toISOString(),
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

  // Crash-safety: mark the session interrupted if we die mid-turn, and flush
  // the debug stream. getSessionId/isBusy read the *current* session closure.
  installCrashSafety({
    getSessionId: () => session.currentSessionId(),
    isBusy: () => session.isBusy(),
    flush: () => debugStream?.end(),
  });

  const renderApp = () => {
    rerender(
      React.createElement(App, {
        session,
        model: opts.model,
        cwd: opts.cwd,
        todayCostAtStart: todayAtStart,
        onResume,
        initialNotices,
      }),
    );
  };

  // Swap to a resumed session: dispose the current one, rebuild against the
  // chosen id, and re-render App with the new session (its effect re-subscribes).
  const onResume = (sessionId: string) => {
    void session.dispose().then(() => {
      const carried = sessionSpend(readRecords(LEDGER_FILE), sessionId);
      session = buildSession(sessionId, carried);
      session.start();
      renderApp();
    });
  };

  const { rerender } = render(
    React.createElement(App, {
      session,
      model: opts.model,
      cwd: opts.cwd,
      todayCostAtStart: todayAtStart,
      onResume,
      initialNotices,
    }),
  );
}

function printOnboarding(): void {
  const lines = [
    "",
    "  Aegis — a budget-governed coding agent. Powered by Claude.",
    "",
    "  No ANTHROPIC_API_KEY found. To get started:",
    "",
    "    1. Create a key at https://console.anthropic.com/settings/keys",
    "    2. export ANTHROPIC_API_KEY=sk-ant-...",
    "    3. Run `aegis` again.",
    "",
    "  Third-party providers are also supported via the SDK's env flags",
    "  (CLAUDE_CODE_USE_BEDROCK=1, CLAUDE_CODE_USE_VERTEX=1, etc.).",
    "",
  ];
  console.log(lines.join("\n"));
}
