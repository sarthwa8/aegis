// Pure formatting + presentation helpers. Unit-tested; no React, no network.

export function formatUSD(n: number): string {
  if (n >= 1000) return `$${n.toLocaleString("en-US", { maximumFractionDigits: 0 })}`;
  if (n >= 0.995) return `$${n.toFixed(2)}`;
  return `$${n.toFixed(4)}`;
}

export function formatTokens(n: number): string {
  if (n >= 1_000_000) return `${(n / 1e6).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1e3).toFixed(1)}k`;
  return String(n);
}

/** Bar widths as percentages of the largest value, for the breakdown bars. */
export function barWidths(values: number[]): number[] {
  const max = Math.max(0, ...values);
  if (max === 0) return values.map(() => 0);
  return values.map((v) => Math.round((v / max) * 100));
}

/** Human label for a rollup dimension. */
export function dimensionLabel(d: string): string {
  return { developer: "Developer", project: "Project", model: "Model", day: "Day" }[d] ?? d;
}

/** Shorten a project path to its last segment for display. */
export function shortProject(path: string): string {
  const parts = path.replace(/\/+$/, "").split("/");
  return parts[parts.length - 1] || path;
}
