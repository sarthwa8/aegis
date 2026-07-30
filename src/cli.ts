import { Command } from "commander";
import { AEGIS_VERSION, AEGIS_TAGLINE } from "./version.js";
import { loadConfig, loadPricingOverrides } from "./config/settings.js";
import { ConfigError } from "./config/schema.js";
import type { AegisConfig } from "./config/settings.js";

async function main(): Promise<void> {
  loadPricingOverrides();
  // Fail loud on a broken config rather than silently running unbudgeted.
  let config: AegisConfig;
  try {
    config = loadConfig();
  } catch (err) {
    if (err instanceof ConfigError) {
      console.error(`\nConfiguration error: ${err.message}\nFix or delete the file, or run \`aegis doctor\`.\n`);
      process.exit(2);
    }
    throw err;
  }
  const program = new Command();

  program
    .name("aegis")
    .description(AEGIS_TAGLINE)
    .version(AEGIS_VERSION);

  program
    .option("-p, --print <prompt>", "run a single prompt non-interactively and exit")
    .option("-m, --model <model>", "model to use", config.defaultModel)
    .option("--budget <usd>", "hard session budget in USD (graceful stop)", parseFloat)
    .option("--continue", "resume the most recent session in this directory")
    .option("--resume <sessionId>", "resume a specific session")
    .option("--allow-write", "in one-shot mode, allow file edits (default read-only)")
    .option("--debug-json <file>", "append every raw SDK message to a JSONL file")
    .action(async (opts) => {
      const cwd = process.cwd();
      const model: string = opts.model;
      const budgetUsd: number | undefined =
        opts.budget ?? config.defaultBudgetUsd ?? undefined;

      if (opts.print) {
        const { runOneShot } = await import("./oneshot.js");
        const code = await runOneShot({
          prompt: opts.print,
          model,
          cwd,
          budgetUsd,
          debugJsonFile: opts.debugJson,
          allowWrite: opts.allowWrite,
        });
        process.exit(code);
      }

      // Interactive REPL.
      const { startRepl } = await import("./ui/start.js");
      await startRepl({
        model,
        cwd,
        budgetUsd,
        continueRecent: Boolean(opts.continue),
        resumeSessionId: opts.resume,
        debugJsonFile: opts.debugJson,
      });
    });

  program
    .command("spend")
    .description("show recorded spend from the local ledger")
    .option("--by <dimension>", "group by: project | model | day", "project")
    .option("--days <n>", "only include the last N days", (v) => parseInt(v, 10))
    .action(async (opts) => {
      const { runSpendReport } = await import("./reports.js");
      const by = ["project", "model", "day"].includes(opts.by) ? opts.by : "project";
      runSpendReport({ by, days: opts.days });
    });

  program
    .command("estimate <prompt>")
    .description("print worst-case and typical cost without calling the API")
    .option("--max-turns <n>", "assumed max agentic turns", (v) => parseInt(v, 10), 15)
    .action(async (prompt, opts, cmd) => {
      const { runEstimate } = await import("./reports.js");
      // -m/--model lives on the root command; optsWithGlobals merges it in.
      const model: string = cmd.optsWithGlobals().model ?? config.defaultModel;
      runEstimate({ prompt, model, cwd: process.cwd(), maxTurns: opts.maxTurns });
    });

  program
    .command("doctor")
    .description("check environment and data health")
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

  // --- Team tier (cloud) ---
  program
    .command("login")
    .description("connect this machine to your team's Aegis control plane")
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
    .description("remove stored cloud credentials")
    .action(async () => {
      const { runLogout } = await import("./cloud/commands.js");
      process.exit(runLogout());
    });

  program
    .command("sync")
    .description("push local spend to your team's control plane (tamper-evident)")
    .action(async () => {
      const { runSync } = await import("./cloud/commands.js");
      process.exit(await runSync());
    });

  program
    .command("policy")
    .description("show your org's spend policy (caps and model allowlists)")
    .action(async () => {
      const { runPolicy } = await import("./cloud/commands.js");
      process.exit(await runPolicy());
    });

  await program.parseAsync(process.argv);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
