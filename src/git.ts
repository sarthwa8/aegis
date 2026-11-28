// Minimal, never-throwing git probes. Spend is attributed to the branch a
// session ran on, so "what did this feature cost in agent spend" has an answer.

import { spawnSync } from "node:child_process";

function git(cwd: string, args: string[]): string | undefined {
  try {
    const r = spawnSync("git", args, { cwd, encoding: "utf8", timeout: 2000, stdio: ["ignore", "pipe", "ignore"] });
    return r.status === 0 ? r.stdout.trim() : undefined;
  } catch {
    return undefined;
  }
}

export function gitBranch(cwd: string): string | undefined {
  const b = git(cwd, ["rev-parse", "--abbrev-ref", "HEAD"]);
  return b && b !== "HEAD" ? b : undefined;
}

export interface GitSnapshot {
  branch?: string;
  /** `git diff --stat HEAD` summary of uncommitted changes, if any. */
  diffStat?: string;
}

export function gitSnapshot(cwd: string): GitSnapshot {
  const branch = gitBranch(cwd);
  if (!branch && git(cwd, ["rev-parse", "--git-dir"]) === undefined) return {};
  const stat = git(cwd, ["diff", "--stat", "HEAD"]);
  return { branch, diffStat: stat || undefined };
}
