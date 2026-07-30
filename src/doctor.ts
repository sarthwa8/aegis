// `aegis doctor` — environment + data health checks with actionable fixes.
// Read-only except it never mutates; safe to run anytime.

import fs from "node:fs";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { AEGIS_DIR, CONFIG_FILE, LEDGER_FILE } from "./config/paths.js";
import { readLedger, verifyLedger } from "./cost/ledger.js";
import { loadConfig } from "./config/settings.js";
import { ConfigError } from "./config/schema.js";

type Status = "ok" | "warn" | "fail";
interface Check {
  status: Status;
  label: string;
  detail?: string;
  fix?: string;
}

export function runDoctor(): number {
  const checks: Check[] = [
    checkNode(),
    checkAuth(),
    checkTty(),
    checkEngine(),
    checkDocker(),
    checkAegisDir(),
    checkConfig(),
    checkLedger(),
  ];

  const glyph: Record<Status, string> = { ok: "✓", warn: "!", fail: "✗" };
  const color: Record<Status, string> = { ok: "\x1b[32m", warn: "\x1b[33m", fail: "\x1b[31m" };
  const reset = "\x1b[0m";

  console.log("\nAegis doctor\n");
  for (const c of checks) {
    console.log(`  ${color[c.status]}${glyph[c.status]}${reset} ${c.label}${c.detail ? ` — ${c.detail}` : ""}`);
    if (c.fix && c.status !== "ok") console.log(`      → ${c.fix}`);
  }
  const failed = checks.filter((c) => c.status === "fail").length;
  const warned = checks.filter((c) => c.status === "warn").length;
  console.log(
    `\n${failed ? `${failed} failing` : "No failures"}${warned ? `, ${warned} warning${warned === 1 ? "" : "s"}` : ""}.\n`,
  );
  return failed > 0 ? 1 : 0;
}

function checkNode(): Check {
  const major = parseInt(process.versions.node.split(".")[0], 10);
  return major >= 20
    ? { status: "ok", label: "Node.js", detail: process.versions.node }
    : { status: "fail", label: "Node.js", detail: `${process.versions.node} (need ≥ 20)`, fix: "Install Node 20+ (nvm install 20)." };
}

function checkAuth(): Check {
  if (process.env.ANTHROPIC_API_KEY) return { status: "ok", label: "Credentials", detail: "ANTHROPIC_API_KEY" };
  if (process.env.ANTHROPIC_AUTH_TOKEN) return { status: "ok", label: "Credentials", detail: "ANTHROPIC_AUTH_TOKEN" };
  for (const flag of ["CLAUDE_CODE_USE_BEDROCK", "CLAUDE_CODE_USE_VERTEX", "CLAUDE_CODE_USE_FOUNDRY", "CLAUDE_CODE_USE_ANTHROPIC_AWS"]) {
    if (process.env[flag]) return { status: "ok", label: "Credentials", detail: flag };
  }
  return { status: "fail", label: "Credentials", detail: "none found", fix: "export ANTHROPIC_API_KEY=sk-ant-… (console.anthropic.com/settings/keys)" };
}

function checkTty(): Check {
  return process.stdin.isTTY
    ? { status: "ok", label: "Terminal", detail: "interactive TTY" }
    : { status: "warn", label: "Terminal", detail: "not a TTY", fix: "Interactive mode needs a terminal; use `aegis -p` in scripts." };
}

function checkEngine(): Check {
  try {
    // The SDK bundles the engine binary as an optional dep; resolving the
    // package confirms it installed.
    createRequire(import.meta.url).resolve("@anthropic-ai/claude-agent-sdk");
    return { status: "ok", label: "Agent SDK engine", detail: "bundled" };
  } catch {
    return { status: "fail", label: "Agent SDK engine", detail: "not resolvable", fix: "Reinstall: npm install @anthropic-ai/claude-agent-sdk" };
  }
}

function checkDocker(): Check {
  try {
    const out = execFileSync("docker", ["--version"], { stdio: ["ignore", "pipe", "ignore"] }).toString().trim();
    return { status: "ok", label: "Docker (for --sandbox)", detail: out };
  } catch {
    return { status: "warn", label: "Docker (for --sandbox)", detail: "not found", fix: "Optional — only needed for sandboxed execution mode." };
  }
}

function checkAegisDir(): Check {
  try {
    fs.mkdirSync(AEGIS_DIR, { recursive: true });
    fs.accessSync(AEGIS_DIR, fs.constants.W_OK);
    return { status: "ok", label: "Data directory", detail: AEGIS_DIR };
  } catch (err) {
    return { status: "fail", label: "Data directory", detail: (err as Error).message, fix: `Ensure ${AEGIS_DIR} is writable.` };
  }
}

function checkConfig(): Check {
  try {
    loadConfig();
    return fs.existsSync(CONFIG_FILE)
      ? { status: "ok", label: "Config", detail: "valid" }
      : { status: "ok", label: "Config", detail: "using defaults (no config file)" };
  } catch (err) {
    if (err instanceof ConfigError) {
      return { status: "fail", label: "Config", detail: err.detail, fix: `Fix or delete ${CONFIG_FILE}.` };
    }
    return { status: "fail", label: "Config", detail: (err as Error).message };
  }
}

function checkLedger(): Check {
  const { records, skipped } = readLedger(LEDGER_FILE);
  if (skipped > 0) {
    return {
      status: "warn",
      label: "Spend ledger",
      detail: `${records.length} records, ${skipped} corrupt line${skipped === 1 ? "" : "s"}`,
      fix: "Run `aegis gc` to quarantine corrupt lines.",
    };
  }
  const chain = verifyLedger(LEDGER_FILE);
  if (!chain.valid) {
    return {
      status: "fail",
      label: "Spend ledger",
      detail: `tamper-evidence chain broken at record ${chain.brokenAt}`,
      fix: "A record was edited or reordered after it was written. Investigate before trusting spend totals.",
    };
  }
  return {
    status: "ok",
    label: "Spend ledger",
    detail: `${records.length} records${chain.chainedCount ? `, chain verified` : ""}`,
  };
}
