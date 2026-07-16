// Local risk heuristics for tool calls. Pure and testable so the rules can be
// unit-pinned and reused later by config-defined guard hooks. These do NOT
// block — they annotate the permission prompt so the human decides with eyes
// open. The SDK's own decisionReason/blockedPath are surfaced alongside these.

export type RiskSeverity = "high" | "medium";

export interface RiskFlag {
  severity: RiskSeverity;
  message: string;
}

interface Pattern {
  test: RegExp;
  severity: RiskSeverity;
  message: string;
}

// Ordered most-severe-first; each matched pattern adds one flag.
const BASH_PATTERNS: Pattern[] = [
  { test: /\brm\s+(-[a-z]*r[a-z]*f|-[a-z]*f[a-z]*r)\b/i, severity: "high", message: "recursive force-delete (rm -rf)" },
  { test: /:\s*\(\s*\)\s*\{.*\|.*&\s*\}\s*;/, severity: "high", message: "looks like a fork bomb" },
  { test: /\bmkfs\b|\bdd\s+if=/i, severity: "high", message: "can overwrite a disk (mkfs/dd)" },
  { test: /\b(curl|wget)\b[^\n|]*\|\s*(sudo\s+)?(sh|bash|zsh)\b/i, severity: "high", message: "pipes a remote script straight into a shell" },
  { test: /\bgit\s+push\b[^\n]*(--force\b|(^|\s)-f(\s|$)|--force-with-lease)/i, severity: "medium", message: "force-push rewrites remote history" },
  { test: /\bsudo\b/i, severity: "medium", message: "runs with elevated privileges (sudo)" },
  { test: /\bchmod\s+(-R\s+)?0?777\b/i, severity: "medium", message: "makes files world-writable (chmod 777)" },
  { test: /(^|\s)>\s*\/(dev|etc|sys|proc|boot)\b/i, severity: "high", message: "redirects into a system path" },
  { test: /\$ANTHROPIC|\$\{?ANTHROPIC|\bprintenv\b|\benv\b\s*\|/i, severity: "high", message: "reads environment variables — possible secret exfiltration" },
  { test: /\bgit\s+reset\s+--hard\b/i, severity: "medium", message: "discards uncommitted work (git reset --hard)" },
];

/**
 * Assess a tool call. `cwd` enables the "writes outside the project" check for
 * file tools. Returns zero or more flags; empty means nothing notable.
 */
export function riskFlags(
  toolName: string,
  input: Record<string, unknown>,
  opts?: { cwd?: string },
): RiskFlag[] {
  const flags: RiskFlag[] = [];

  if (toolName === "Bash" && typeof input.command === "string") {
    for (const p of BASH_PATTERNS) {
      if (p.test.test(input.command)) flags.push({ severity: p.severity, message: p.message });
    }
  }

  // File-writing tools targeting a path outside the working directory.
  const filePath = typeof input.file_path === "string" ? input.file_path : undefined;
  if ((toolName === "Write" || toolName === "Edit" || toolName === "MultiEdit") && filePath && opts?.cwd) {
    if (isOutsideCwd(filePath, opts.cwd)) {
      flags.push({ severity: "high", message: `writes outside the project directory (${filePath})` });
    }
  }

  return flags;
}

/** Highest severity among flags, or null when there are none. */
export function overallSeverity(flags: RiskFlag[]): RiskSeverity | null {
  if (flags.some((f) => f.severity === "high")) return "high";
  if (flags.length > 0) return "medium";
  return null;
}

function isOutsideCwd(filePath: string, cwd: string): boolean {
  // Absolute path not under cwd, or traversal that climbs above it.
  const normalized = filePath.replace(/\\/g, "/");
  if (normalized.startsWith("/")) {
    return !normalized.startsWith(cwd.replace(/\\/g, "/") + "/") && normalized !== cwd;
  }
  // Relative path: count net upward traversal.
  let depth = 0;
  for (const seg of normalized.split("/")) {
    if (seg === "..") depth--;
    else if (seg !== "." && seg !== "") depth++;
    if (depth < 0) return true;
  }
  return false;
}
