// Non-interactive one-shot mode: `aegis -p "..."`. Streams the answer, prints a
// cost summary, and (via --debug-json) dumps every raw SDK message so we can
// confirm field shapes and harvest test fixtures.

import fs from "node:fs";
import { query, type Options, type SDKMessage } from "@anthropic-ai/claude-agent-sdk";
import { costUSD, formatUSD, isUnpriced } from "./cost/pricing.js";
import { appendRecord } from "./cost/ledger.js";
import { LEDGER_FILE } from "./config/paths.js";

export interface OneShotArgs {
  prompt: string;
  model: string;
  cwd: string;
  budgetUsd?: number;
  debugJsonFile?: string;
  allowWrite?: boolean;
}

export async function runOneShot(args: OneShotArgs): Promise<number> {
  const options: Options = {
    model: args.model,
    cwd: args.cwd,
    systemPrompt: { type: "preset", preset: "claude_code" },
    settingSources: ["project"],
    permissionMode: args.allowWrite ? "acceptEdits" : "default",
    allowedTools: args.allowWrite
      ? undefined
      : ["Read", "Glob", "Grep", "WebSearch", "WebFetch"],
    stderr: () => {},
  };
  if (args.budgetUsd) options.maxBudgetUsd = args.budgetUsd;

  let sessionId = "";
  let reportedCost: number | undefined;
  let fallbackCost = 0;
  let numTurns = 0;
  let authFailed = false;
  const tokens = { input: 0, output: 0 };

  const debug = args.debugJsonFile
    ? fs.createWriteStream(args.debugJsonFile, { flags: "a" })
    : undefined;

  try {
    for await (const msg of query({ prompt: args.prompt, options })) {
      debug?.write(JSON.stringify(msg) + "\n");
      handle(msg);
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (authFailed || /not logged in|authentication/i.test(message)) {
      printAuthHelp();
      return 1;
    }
    process.stderr.write(`\nError: ${message}\n`);
    return 1;
  } finally {
    debug?.end();
  }

  if (authFailed) {
    printAuthHelp();
    return 1;
  }

  function handle(msg: SDKMessage): void {
    if (msg.type === "system" && msg.subtype === "init") {
      sessionId = msg.session_id;
      return;
    }
    if (msg.type === "assistant") {
      if ((msg as { error?: string }).error === "authentication_failed") {
        authFailed = true;
        return;
      }
      const content = (msg.message?.content ?? []) as { type?: string; text?: string; name?: string }[];
      for (const b of content) {
        if (b.type === "text" && b.text) process.stdout.write(b.text);
        else if (b.type === "tool_use") process.stderr.write(`\n  · ${b.name}\n`);
      }
      const u = msg.message?.usage as unknown as Record<string, number> | undefined;
      if (u) {
        fallbackCost += costUSD(args.model, {
          inputTokens: u.input_tokens ?? 0,
          outputTokens: u.output_tokens ?? 0,
          cacheReadTokens: u.cache_read_input_tokens ?? 0,
          cacheWriteTokens: u.cache_creation_input_tokens ?? 0,
        });
        tokens.input += u.input_tokens ?? 0;
        tokens.output += u.output_tokens ?? 0;
      }
      return;
    }
    if (msg.type === "result") {
      numTurns = msg.num_turns ?? 0;
      if (typeof msg.total_cost_usd === "number") reportedCost = msg.total_cost_usd;
    }
  }

  const cost = reportedCost ?? fallbackCost;
  const priced = !isUnpriced(args.model) || reportedCost !== undefined;
  const costStr = priced ? formatUSD(cost) : "unpriced";
  process.stdout.write(`\n\n\x1b[2m— done · ${costStr} · ${numTurns} turns · ${args.model}\x1b[0m\n`);

  if (sessionId && priced && cost > 0) {
    appendRecord(LEDGER_FILE, {
      ts: new Date().toISOString(),
      projectDir: args.cwd,
      sessionId,
      model: args.model,
      usage: { input: tokens.input, output: tokens.output, cacheRead: 0, cacheWrite: 0 },
      costUsd: cost,
    });
  }
  return 0;
}

function printAuthHelp(): void {
  process.stderr.write(
    [
      "",
      "Aegis needs Claude API credentials.",
      "",
      "  1. Create a key at https://console.anthropic.com/settings/keys",
      "  2. export ANTHROPIC_API_KEY=sk-ant-...",
      "  3. Run the command again.",
      "",
      "Bedrock/Vertex/Foundry are supported via CLAUDE_CODE_USE_BEDROCK=1 etc.",
      "",
    ].join("\n"),
  );
}
