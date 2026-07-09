// REPL entry point: wires the AgentSession to the Ink App, handles session
// persistence, ledger writes, and the resume flow.

import fs from "node:fs";
import React from "react";
import { render } from "ink";
import { AgentSession } from "../session/agentSession.js";
import { App, setSessionLister } from "./App.js";
import { upsertSession, sessionsForCwd, mostRecentSession } from "../session/store.js";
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

  const renderApp = () => {
    rerender(
      React.createElement(App, {
        session,
        model: opts.model,
        cwd: opts.cwd,
        todayCostAtStart: todayAtStart,
        onResume,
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
