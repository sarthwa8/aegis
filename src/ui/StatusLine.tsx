import path from "node:path";
import React from "react";
import { Box, Text } from "ink";
import { formatUSD } from "../cost/pricing.js";
import type { BudgetStatus } from "../cost/budget.js";

export interface StatusLineProps {
  model: string;
  cwd: string;
  sessionCostUsd: number;
  todayCostUsd: number;
  budget?: BudgetStatus;
  busy: boolean;
  unpriced: boolean;
}

function budgetBar(fraction: number, width = 10): string {
  const filled = Math.min(width, Math.max(0, Math.round(fraction * width)));
  return "▓".repeat(filled) + "░".repeat(width - filled);
}

export function StatusLine(props: StatusLineProps): React.ReactElement {
  const { model, cwd, sessionCostUsd, todayCostUsd, budget, busy, unpriced } = props;
  const dir = path.basename(cwd) || cwd;

  let budgetColor: "green" | "yellow" | "red" = "green";
  if (budget) {
    if (budget.state === "halted") budgetColor = "red";
    else if (budget.fraction >= 0.8) budgetColor = "yellow";
  }

  return (
    <Box>
      <Text backgroundColor="blue" color="white">
        {" "}
        {busy ? "● " : "  "}aegis{" "}
      </Text>
      <Text dimColor>{" "}{model} · {dir} · </Text>
      <Text color={unpriced ? "gray" : "cyan"}>
        {unpriced ? "unpriced" : formatUSD(sessionCostUsd)} session
      </Text>
      <Text dimColor> · {formatUSD(todayCostUsd)} today</Text>
      {budget && (
        <Text color={budgetColor}>
          {" "}
          · {budgetBar(budget.fraction)} {Math.round(budget.fraction * 100)}% of {formatUSD(budget.limitUsd)}
          {budget.state === "halted" ? " · halted" : budget.state === "wrapping_up" ? " · wrapping up" : ""}
        </Text>
      )}
    </Box>
  );
}
