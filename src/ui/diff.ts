// Minimal line-level diff for permission previews — pure and testable, no deps.
// Uses an LCS so unchanged lines render as context rather than churn, which is
// what makes an Edit preview readable ("what actually changes") instead of a
// wall of remove-everything/add-everything.

export interface DiffLine {
  sign: " " | "-" | "+";
  text: string;
}

/** LCS-based line diff of two strings. */
export function diffLines(oldStr: string, newStr: string): DiffLine[] {
  const a = oldStr.split("\n");
  const b = newStr.split("\n");
  const m = a.length;
  const n = b.length;

  // LCS length table.
  const lcs: number[][] = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      lcs[i][j] = a[i] === b[j] ? lcs[i + 1][j + 1] + 1 : Math.max(lcs[i + 1][j], lcs[i][j + 1]);
    }
  }

  // Walk the table to emit the diff.
  const out: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (a[i] === b[j]) {
      out.push({ sign: " ", text: a[i] });
      i++;
      j++;
    } else if (lcs[i + 1][j] >= lcs[i][j + 1]) {
      out.push({ sign: "-", text: a[i] });
      i++;
    } else {
      out.push({ sign: "+", text: b[j] });
      j++;
    }
  }
  while (i < m) out.push({ sign: "-", text: a[i++] });
  while (j < n) out.push({ sign: "+", text: b[j++] });
  return out;
}

export interface ToolDiff {
  /** File the change targets, when known. */
  file?: string;
  lines: DiffLine[];
  /** True when the full diff was longer than the cap and got truncated. */
  truncated: boolean;
}

/**
 * Build a preview diff for a file-mutating tool call, or null if the tool
 * isn't one we preview. Handles Edit (old→new), Write (whole new file), and
 * MultiEdit (each edit stacked). Capped so a huge write can't flood the prompt.
 */
export function toolDiff(
  toolName: string,
  input: Record<string, unknown>,
  maxLines = 40,
): ToolDiff | null {
  const file = typeof input.file_path === "string" ? input.file_path : undefined;
  let lines: DiffLine[] = [];

  if (toolName === "Edit" && typeof input.old_string === "string" && typeof input.new_string === "string") {
    lines = diffLines(input.old_string, input.new_string);
  } else if (toolName === "Write" && typeof input.content === "string") {
    lines = input.content.split("\n").map((text) => ({ sign: "+" as const, text }));
  } else if (toolName === "MultiEdit" && Array.isArray(input.edits)) {
    for (const edit of input.edits as { old_string?: unknown; new_string?: unknown }[]) {
      if (typeof edit.old_string === "string" && typeof edit.new_string === "string") {
        lines.push(...diffLines(edit.old_string, edit.new_string));
      }
    }
  } else {
    return null;
  }

  const truncated = lines.length > maxLines;
  return { file, lines: truncated ? lines.slice(0, maxLines) : lines, truncated };
}
