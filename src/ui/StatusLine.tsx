import path from "node:path";
import React from "react";
import { Box, Text, useStdout } from "ink";
import { formatUSD } from "../cost/pricing.js";
import type { BudgetStatus } from "../cost/budget.js";
import { CONTEXT_NUDGE_TOKENS } from "../session/agentSession.js";

export interface StatusLineProps {
  model: string;
  cwd: string;
  sessionCostUsd: number;
  todayCostUsd: number;
  budget?: BudgetStatus;
  busy: boolean;
  unpriced: boolean;
  contextTokens?: number;
  mode?: string;
  effort?: string;
}

interface Segment {
  text: string;
  /** Higher survives longer on a narrow terminal. */
  priority: number;
  color?: string;
  dim?: boolean;
}

function budgetBar(fraction: number, width = 8): string {
  const filled = Math.min(width, Math.max(0, Math.round(fraction * width)));
  return "▓".repeat(filled) + "░".repeat(width - filled);
}

function money(n: number): string {
  return n < 1 && Math.round(n * 100) === n * 100 ? `$${n.toFixed(2)}` : formatUSD(n);
}

/** Drop the lowest-priority segments until the line fits. Exported for tests. */
export function fitSegments<T extends { text: string; priority: number }>(segments: T[], width: number, fixed = 0): T[] {
  const kept = [...segments];
  const len = () => fixed + kept.reduce((n, s) => n + s.text.length + 3, 0);
  while (len() > width && kept.length > 1) {
    const lowest = kept.reduce((lo, s) => (s.priority < lo.priority ? s : lo));
    kept.splice(kept.indexOf(lowest), 1);
  }
  return kept;
}

export function StatusLine(props: StatusLineProps): React.ReactElement {
  const { model, cwd, sessionCostUsd, todayCostUsd, budget, busy, unpriced, contextTokens, mode, effort } = props;
  const { stdout } = useStdout();
  const columns = stdout?.columns ?? 100;

  let budgetColor = "green";
  if (budget) {
    if (budget.state === "halted") budgetColor = "red";
    else if (budget.fraction >= 0.8) budgetColor = "yellow";
  }

  const all: Segment[] = [
    { text: model, priority: 3, dim: true },
    { text: path.basename(cwd) || cwd, priority: 1, dim: true },
    { text: `${unpriced ? "unpriced" : formatUSD(sessionCostUsd)} session`, priority: 10, color: unpriced ? "gray" : "cyan" },
    { text: `${formatUSD(todayCostUsd)} today`, priority: 2, dim: true },
  ];
  if (mode === "plan") all.push({ text: "plan mode", priority: 7, color: "cyan" });
  else if (mode === "acceptEdits") all.push({ text: "auto-edit", priority: 6, color: "yellow" });
  if (effort) all.push({ text: `effort ${effort}`, priority: 5, dim: true });
  if (contextTokens) {
    const big = contextTokens >= CONTEXT_NUDGE_TOKENS;
    all.push({ text: `ctx ${Math.round(contextTokens / 1000)}k`, priority: big ? 8 : 4, color: big ? "yellow" : undefined, dim: !big });
  }
  if (budget) {
    const state = budget.state === "halted" ? " · halted" : budget.state === "wrapping_up" ? " · wrapping up" : "";
    all.push({
      text: `${budgetBar(budget.fraction)} ${Math.round(budget.fraction * 100)}% of ${money(budget.limitUsd)}${state}`,
      priority: 9,
      color: budgetColor,
    });
  }
  const shown = fitSegments(all, columns - 1, 9);

  return (
    <Box>
      <Text backgroundColor="blue" color="white">
        {busy ? " ● aegis " : "   aegis "}
      </Text>
      {shown.map((s, i) => (
        <Text key={i} color={s.color} dimColor={s.dim}>
          {i === 0 ? " " : " · "}
          {s.text}
        </Text>
      ))}
    </Box>
  );
}
