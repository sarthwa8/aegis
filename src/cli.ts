import { Command, Option } from "commander";
import { PENNY_VERSION, PENNY_TAGLINE } from "./version.js";
import { loadConfig, loadPricingOverrides } from "./config/settings.js";
import { ConfigError } from "./config/schema.js";
import { parsePositiveInt, parseUsd } from "./args.js";
import type { PennyConfig } from "./config/settings.js";

const EXAMPLES = `
Works with the coding agents you already use (Claude Code and Codex today).

Examples:
  $ penny                                  an overview: usage, open handoffs, memory
  $ penny usage                            what each agent used, and plan limits where recorded
  $ penny blame src/auth.ts                which AI session wrote which lines, from what prompt
  $ penny memory add "use pnpm, never npm" one note, synced to CLAUDE.md, AGENTS.md and more
  $ penny handoff && penny pickup --to codex   continue a Claude Code task in Codex
  $ penny cc install --budget 2            cost status line, budget cap and auto-handoffs in Claude Code

Docs: https://penny-code.vercel.app/docs/`;

// Commands Claude Code runs as hooks. They must never exit 2: for a PreToolUse
// hook that means "block this tool call", so a typo in ~/.penny/config.json
// would otherwise stop every Claude Code session cold.
const HOOK_MODE = process.argv[2] === "cc" && (process.argv[3] === "guard" || process.argv[3] === "statusline" || process.argv[3] === "handoff");

async function main(): Promise<void> {
  loadPricingOverrides();
  // Fail loud on a broken config rather than silently running unbudgeted.
  let config: PennyConfig;
  try {
    config = loadConfig();
  } catch (err) {
    if (HOOK_MODE) {
      config = {};
    } else if (err instanceof ConfigError) {
      console.error(`\nConfiguration error: ${err.message}\nFix or delete the file, or run \`penny doctor\`.\n`);
      process.exit(2);
    } else {
      throw err;
    }
  }
  const program = new Command();

  program
    .name("penny")
    .description(PENNY_TAGLINE)
    .version(PENNY_VERSION, "-v, --version")
    .addHelpText("after", EXAMPLES);

  program.action(async () => {
    const { runOverview } = await import("./overview.js");
    process.exit(runOverview());
  });

  program
    .command("agent")
    .description("Penny's own coding agent, with budgets, plan-then-pay and handoffs built in")
    .option("-p, --print <prompt>", "run one prompt non-interactively and exit")
    .option("-m, --model <model>", "model to use", config.defaultModel)
    .option("--budget <usd>", "session budget in USD: warn at 80%, wrap up at 100%", parseUsd)
    .option("-c, --continue", "resume the most recent session in this directory")
    .option("-r, --resume <sessionId>", "resume a specific session")
    .option("--pickup", "start by continuing the latest handoff in this project")
    .option("--plan", "plan first: investigate read-only, then approve a plan and its estimated cost")
    .addOption(new Option("--effort <level>", "reasoning effort: lower is cheaper and faster").choices(["low", "medium", "high", "xhigh", "max"]))
    .option("--allow-write", "one-shot only: allow file edits (default is read-only)")
    .option("--json", "one-shot only: print a JSON result instead of streaming text")
    .option("--debug-json <file>", "append every raw SDK message to a JSONL file")
    .action(async (opts) => {
      const cwd = process.cwd();
      const model: string = opts.model;
      const budgetUsd: number | undefined = opts.budget ?? config.defaultBudgetUsd;

      if (opts.print) {
        const { runOneShot } = await import("./oneshot.js");
        const code = await runOneShot({
          prompt: opts.print,
          model,
          cwd,
          budgetUsd,
          debugJsonFile: opts.debugJson,
          allowWrite: opts.allowWrite,
          json: opts.json,
          effort: opts.effort,
        });
        process.exit(code);
      }

      const { startRepl } = await import("./ui/start.js");
      await startRepl({
        model,
        cwd,
        budgetUsd,
        continueRecent: Boolean(opts.continue),
        resumeSessionId: opts.resume,
        debugJsonFile: opts.debugJson,
        pickup: Boolean(opts.pickup),
        plan: Boolean(opts.plan),
        effort: opts.effort,
      });
    });

  // --- Companion: works with the agents you already use ---
  program
    .command("usage")
    .description("what each of your coding agents used, and how close you are to plan limits")
    .option("--days <n>", "look back N days", parsePositiveInt, 7)
    .option("--json", "machine-readable output")
    .action(async (opts) => {
      const { runUsage } = await import("./usage.js");
      process.exit(runUsage({ days: opts.days, json: opts.json }));
    });

  program
    .command("blame [file]")
    .description("which AI session wrote each line, and from what prompt (file or file:10-40); no file lists AI-edited files")
    .option("--days <n>", "how far back to look in agent history", parsePositiveInt, 90)
    .option("--json", "machine-readable output")
    .action(async (file, opts) => {
      const { runBlame } = await import("./blame.js");
      process.exit(runBlame({ target: file ?? "", days: opts.days, json: opts.json }));
    });

  program
    .command("memory [action] [args...]")
    .description("one set of project notes for every agent: add, remove, sync, check")
    .option("--all", "also write GEMINI.md, Cursor rules and Copilot instructions")
    .action(async (action, args, opts) => {
      const { runMemory } = await import("./memorySync.js");
      process.exit(runMemory({ action, args: args ?? [], all: opts.all }));
    });

  program
    .command("handoff")
    .description("write a handoff note from your latest Claude Code or Codex session here")
    .addOption(new Option("--from <agent>", "which agent's session").choices(["claude-code", "codex"]))
    .option("--note <text>", "add your own note on top")
    .action(async (opts) => {
      const { runHandoff } = await import("./crossHandoff.js");
      process.exit(runHandoff({ from: opts.from, note: opts.note }));
    });

  program
    .command("pickup")
    .description("continue the latest handoff in any agent")
    .addOption(new Option("--to <agent>", "agent to start").choices(["claude", "codex", "gemini"]))
    .option("--print", "print the prompt instead of launching an agent")
    .action(async (opts) => {
      const { runPickup } = await import("./crossHandoff.js");
      process.exit(runPickup({ to: opts.to, print: opts.print }));
    });

  program
    .command("demo")
    .description("watch a scripted session on the real budget engine — no API key, no cost")
    .addOption(new Option("--step-delay <ms>", "pause between agent steps").argParser(parsePositiveInt).hideHelp())
    .action(async (opts) => {
      const { startDemo } = await import("./ui/start.js");
      await startDemo({ cwd: process.cwd(), stepDelayMs: opts.stepDelay });
    });

  program
    .command("estimate <prompt>")
    .description("worst-case and typical cost of a task, without calling the API")
    .option("-m, --model <model>", "model to price", config.defaultModel)
    .option("--max-turns <n>", "agent turns to assume", parsePositiveInt, 15)
    .option("--json", "machine-readable output")
    .action(async (prompt, opts, cmd) => {
      const { runEstimate } = await import("./reports.js");
      // -m and --json are also root options, so read them merged with globals.
      const g = cmd.optsWithGlobals();
      const model: string = g.model ?? config.defaultModel;
      process.exit(runEstimate({ prompt, model, cwd: process.cwd(), maxTurns: opts.maxTurns, json: Boolean(g.json) }));
    });

  program
    .command("spend")
    .description("recorded spend from your local ledger")
    .addOption(new Option("--by <dimension>", "group by").choices(["project", "model", "day", "session", "branch"]).default("project"))
    .option("--days <n>", "only the last N days", parsePositiveInt)
    .option("--json", "machine-readable output")
    .action(async (opts, cmd) => {
      const { runSpendReport } = await import("./reports.js");
      process.exit(runSpendReport({ by: opts.by, days: opts.days, json: Boolean(cmd.optsWithGlobals().json) }));
    });

  program
    .command("sessions")
    .description("past sessions here, with what each cost")
    .option("--all", "every project, not just this directory")
    .option("-n, --limit <n>", "how many to show", parsePositiveInt, 20)
    .option("--json", "machine-readable output")
    .action(async (opts, cmd) => {
      const { runSessions } = await import("./reports.js");
      process.exit(runSessions({ cwd: process.cwd(), all: opts.all, limit: opts.limit, json: Boolean(cmd.optsWithGlobals().json) }));
    });

  program
    .command("handoffs")
    .description("handoff notes in this project (written by /handoff or a budget stop)")
    .option("--show", "print the newest one")
    .action(async (opts) => {
      const { runHandoffs } = await import("./reports.js");
      process.exit(runHandoffs({ cwd: process.cwd(), show: opts.show }));
    });

  program
    .command("models")
    .description("models Penny can price, with their per-token rates")
    .option("--json", "machine-readable output")
    .action(async (_opts, cmd) => {
      const { runModels } = await import("./reports.js");
      process.exit(runModels({ json: Boolean(cmd.optsWithGlobals().json) }));
    });

  const configCmd = program.command("config").description("show or change your default model and budget");
  configCmd.action(async () => {
    const { runConfigShow } = await import("./configCommand.js");
    process.exit(runConfigShow());
  });
  configCmd
    .command("set <key> <value>")
    .description("set budget (USD per session) or model")
    .action(async (key, value) => {
      const { runConfigSet } = await import("./configCommand.js");
      process.exit(runConfigSet(key, value));
    });
  configCmd
    .command("unset <key>")
    .description("remove a setting")
    .action(async (key) => {
      const { runConfigUnset } = await import("./configCommand.js");
      process.exit(runConfigUnset(key));
    });

  // --- Penny for Claude Code ---
  const cc = program
    .command("cc")
    .description("Penny for Claude Code: cost status line, per-session budget guard, spend report");
  cc.action(async () => {
    const { runCcStatus } = await import("./claudecode/commands.js");
    process.exit(runCcStatus());
  });
  cc.command("install")
    .description("add the status line and budget guard to Claude Code's settings")
    .option("--budget <usd>", "per-session budget for Claude Code", parseUsd)
    .option("--force", "replace an existing status line")
    .option("--project", "write .claude/settings.local.json in this project instead")
    .action(async (opts, cmd) => {
      const { runCcInstall } = await import("./claudecode/commands.js");
      // --budget is also a root option, so read it merged with globals.
      process.exit(runCcInstall({ ...opts, budget: cmd.optsWithGlobals().budget }));
    });
  cc.command("uninstall")
    .description("remove Penny from Claude Code's settings")
    .option("--project", "edit .claude/settings.local.json in this project instead")
    .action(async (opts) => {
      const { runCcUninstall } = await import("./claudecode/commands.js");
      process.exit(runCcUninstall(opts));
    });
  cc.command("budget [usd]")
    .description("show or set the per-session budget (`off` removes it)")
    .action(async (usd) => {
      const { runCcBudget } = await import("./claudecode/commands.js");
      process.exit(runCcBudget(usd));
    });
  cc.command("spend")
    .description("what your Claude Code sessions cost, at API list prices")
    .option("--days <n>", "look back N days", parsePositiveInt, 30)
    .option("--json", "machine-readable output")
    .action(async (opts, cmd) => {
      const { runCcSpend } = await import("./claudecode/commands.js");
      process.exit(runCcSpend({ days: opts.days, json: Boolean(cmd.optsWithGlobals().json) }));
    });
  cc.command("statusline", { hidden: true }).action(async () => {
    const { runCcStatusline } = await import("./claudecode/commands.js");
    process.exit(await runCcStatusline());
  });
  cc.command("handoff", { hidden: true }).action(async () => {
    const { runCcHandoff } = await import("./claudecode/commands.js");
    process.exit(await runCcHandoff());
  });
  cc.command("guard", { hidden: true }).action(async () => {
    const { runCcGuard } = await import("./claudecode/commands.js");
    process.exit(await runCcGuard());
  });

  program
    .command("doctor")
    .description("check your environment and the integrity of your spend data")
    .action(async () => {
      const { runDoctor } = await import("./doctor.js");
      process.exit(runDoctor());
    });

  program
    .command("gc")
    .description("repair the spend ledger by quarantining corrupt lines")
    .action(async () => {
      const { repairLedger } = await import("./cost/ledger.js");
      const { LEDGER_FILE } = await import("./config/paths.js");
      const removed = repairLedger(LEDGER_FILE);
      console.log(removed === 0 ? "Ledger is clean — nothing to repair." : `Quarantined ${removed} corrupt line${removed === 1 ? "" : "s"}.`);
    });

  // --- Team tier (self-hosted control plane) ---
  program
    .command("login")
    .description("team tier: connect this machine to your team's control plane")
    .option("--url <url>", "API base URL (terraform output api_base_url)")
    .option("--region <region>", "Cognito region")
    .option("--client-id <id>", "Cognito CLI client id (terraform output cognito_cli_client_id)")
    .option("--org <orgId>", "your organization id")
    .option("--email <email>", "developer email")
    .action(async (opts) => {
      const { runLogin } = await import("./cloud/commands.js");
      process.exit(await runLogin({ url: opts.url, region: opts.region, clientId: opts.clientId, org: opts.org, email: opts.email }));
    });

  program
    .command("logout")
    .description("team tier: remove stored credentials")
    .action(async () => {
      const { runLogout } = await import("./cloud/commands.js");
      process.exit(runLogout());
    });

  program
    .command("sync")
    .description("team tier: push your hash-chained spend ledger (verified server-side)")
    .action(async () => {
      const { runSync } = await import("./cloud/commands.js");
      process.exit(await runSync());
    });

  program
    .command("policy")
    .description("team tier: show your org's caps and model allowlist")
    .action(async () => {
      const { runPolicy } = await import("./cloud/commands.js");
      process.exit(await runPolicy());
    });

  await program.parseAsync(process.argv);
}

main().catch((err) => {
  if (HOOK_MODE) process.exit(0);
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
