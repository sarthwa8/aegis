// Non-interactive one-shot mode: `penny -p "..."`. Streams the answer, prints a
// cost summary, and records the run in the ledger. Built for scripts and CI:
// distinct exit codes, an optional JSON result, and a hard budget.
//
// Exit codes: 0 success · 1 error · 3 budget exhausted (the run was stopped).

import fs from "node:fs";
import { query, type Options, type SDKMessage } from "@anthropic-ai/claude-agent-sdk";
import { costUSD, formatUSD, isUnpriced } from "./cost/pricing.js";
import { appendRecord } from "./cost/ledger.js";
import { LEDGER_FILE } from "./config/paths.js";

export const EXIT_BUDGET_EXHAUSTED = 3;

export interface OneShotArgs {
  prompt: string;
  model: string;
  cwd: string;
  budgetUsd?: number;
  debugJsonFile?: string;
  allowWrite?: boolean;
  json?: boolean;
  effort?: "low" | "medium" | "high" | "xhigh" | "max";
}

interface Outcome {
  sessionId: string;
  text: string;
  costUsd: number;
  turns: number;
  subtype: string;
  isError: boolean;
  usage: { input: number; output: number; cacheRead: number; cacheWrite: number };
}

export async function runOneShot(args: OneShotArgs): Promise<number> {
  const options: Options = {
    model: args.model,
    cwd: args.cwd,
    systemPrompt: { type: "preset", preset: "claude_code" },
    settingSources: ["project"],
    permissionMode: args.allowWrite ? "acceptEdits" : "default",
    allowedTools: args.allowWrite ? undefined : ["Read", "Glob", "Grep", "WebSearch", "WebFetch"],
    stderr: () => {},
  };
  if (args.budgetUsd) options.maxBudgetUsd = args.budgetUsd;
  if (args.effort) options.effort = args.effort;

  if (isUnpriced(args.model) && !args.json) {
    process.stderr.write(`\x1b[2m(no local price for ${args.model}; using the engine's reported cost)\x1b[0m\n`);
  }

  const out: Outcome = {
    sessionId: "",
    text: "",
    costUsd: 0,
    turns: 0,
    subtype: "",
    isError: false,
    usage: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
  };
  let reportedCost: number | undefined;
  let authFailed = false;
  const provisional = new Map<string, number>(); // message id → locally priced cost

  const debug = args.debugJsonFile ? fs.createWriteStream(args.debugJsonFile, { flags: "a" }) : undefined;

  const handle = (msg: SDKMessage): void => {
    if (msg.type === "system" && msg.subtype === "init") {
      out.sessionId = msg.session_id;
      return;
    }
    if (msg.type === "assistant") {
      if ((msg as { error?: string }).error === "authentication_failed") {
        authFailed = true;
        return;
      }
      const content = (msg.message?.content ?? []) as { type?: string; text?: string; name?: string }[];
      for (const b of content) {
        if (b.type === "text" && b.text) {
          out.text += b.text;
          if (!args.json) process.stdout.write(b.text);
        } else if (b.type === "tool_use" && !args.json) {
          process.stderr.write(`\n\x1b[2m  · ${b.name}\x1b[0m\n`);
        }
      }
      const u = msg.message?.usage as unknown as Record<string, number> | undefined;
      const id = (msg.message as { id?: string } | undefined)?.id ?? `anon-${provisional.size}`;
      if (u) {
        provisional.set(
          id,
          costUSD(args.model, {
            inputTokens: u.input_tokens ?? 0,
            outputTokens: u.output_tokens ?? 0,
            cacheReadTokens: u.cache_read_input_tokens ?? 0,
            cacheWriteTokens: u.cache_creation_input_tokens ?? 0,
          }),
        );
      }
      return;
    }
    if (msg.type === "result") {
      out.turns = msg.num_turns ?? 0;
      out.subtype = msg.subtype;
      out.isError = msg.is_error ?? false;
      if (typeof msg.total_cost_usd === "number") reportedCost = msg.total_cost_usd;
      const u = msg.usage as unknown as Record<string, number> | undefined;
      if (u) {
        out.usage = {
          input: u.input_tokens ?? 0,
          output: u.output_tokens ?? 0,
          cacheRead: u.cache_read_input_tokens ?? 0,
          cacheWrite: u.cache_creation_input_tokens ?? 0,
        };
      }
    }
  };

  try {
    for await (const msg of query({ prompt: args.prompt, options })) {
      debug?.write(JSON.stringify(msg) + "\n");
      handle(msg);
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (authFailed || /not logged in|authentication|api key/i.test(message)) {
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

  const localCost = [...provisional.values()].reduce((a, b) => a + b, 0);
  out.costUsd = reportedCost && reportedCost > 0 ? reportedCost : localCost;
  const priced = !isUnpriced(args.model) || reportedCost !== undefined;
  const budgetHit = out.subtype === "error_max_budget_usd";

  if (out.sessionId && priced && out.costUsd > 0) {
    appendRecord(LEDGER_FILE, {
      ts: new Date().toISOString(),
      projectDir: args.cwd,
      sessionId: out.sessionId,
      model: args.model,
      usage: out.usage,
      costUsd: out.costUsd,
    });
  }

  if (args.json) {
    process.stdout.write(
      JSON.stringify(
        {
          result: out.text,
          costUsd: out.costUsd,
          budgetUsd: args.budgetUsd ?? null,
          budgetExhausted: budgetHit,
          turns: out.turns,
          model: args.model,
          sessionId: out.sessionId,
          status: out.subtype,
        },
        null,
        2,
      ) + "\n",
    );
  } else {
    const costStr = priced ? formatUSD(out.costUsd) : "unpriced";
    const budgetStr = args.budgetUsd ? ` of ${formatUSD(args.budgetUsd)}` : "";
    process.stdout.write(`\n\n\x1b[2m— ${costStr}${budgetStr} · ${out.turns} turn${out.turns === 1 ? "" : "s"} · ${args.model}\x1b[0m\n`);
    if (budgetHit) {
      process.stderr.write(
        `\x1b[33mBudget exhausted — the run was stopped at ${formatUSD(out.costUsd)}. ` +
          `Re-run with a larger --budget, or continue interactively: penny agent --resume ${out.sessionId}\x1b[0m\n`,
      );
    }
  }

  if (budgetHit) return EXIT_BUDGET_EXHAUSTED;
  return out.isError ? 1 : 0;
}

function printAuthHelp(): void {
  process.stderr.write(
    [
      "",
      "Penny needs Claude API credentials.",
      "",
      "  1. Create a key at https://console.anthropic.com/settings/keys",
      "  2. export ANTHROPIC_API_KEY=sk-ant-...",
      "  3. Run the command again.",
      "",
      "Amazon Bedrock, Google Vertex AI and Microsoft Foundry work too:",
      "set CLAUDE_CODE_USE_BEDROCK=1, CLAUDE_CODE_USE_VERTEX=1 or CLAUDE_CODE_USE_FOUNDRY=1.",
      "",
    ].join("\n"),
  );
}
