// BudgetGovernor: the state machine behind --budget.
//
//   ok --(>=80%)--> warned --(>=100%)--> wrapping_up --(turn ends)--> halted
//                                              \--(>=120% mid-turn)--> halted
//
// Semantics ported from Colosseum: budget exhaustion is a recorded, graceful
// stop — never a silent drop. The agent gets exactly one wrap-up turn to land
// the plane; the 120% escape hatch guards against a wrap-up turn that itself
// burns tokens.

export type BudgetState = "ok" | "warned" | "wrapping_up" | "halted";

export type BudgetAction =
  | { type: "warn" }
  | { type: "inject-wrapup"; message: string }
  | { type: "halt" };

export interface BudgetStatus {
  state: BudgetState;
  limitUsd: number;
  spentUsd: number;
  fraction: number;
}

export const WRAPUP_MESSAGE =
  "BUDGET NOTICE: you have reached the session cost limit. Stop starting new " +
  "work. In this final turn: finish or safely abandon the current change, then " +
  "summarize what was completed and what remains.";

const WARN_AT = 0.8;
const WRAP_AT = 1.0;
const KILL_AT = 1.2;

export class BudgetGovernor {
  private currentState: BudgetState = "ok";
  private limit: number;

  constructor(limitUsd: number) {
    if (!(limitUsd > 0)) throw new Error("budget limit must be > 0");
    this.limit = limitUsd;
  }

  get state(): BudgetState {
    return this.currentState;
  }

  status(spentUsd: number): BudgetStatus {
    return {
      state: this.currentState,
      limitUsd: this.limit,
      spentUsd,
      fraction: spentUsd / this.limit,
    };
  }

  /**
   * Feed the current spend; returns the actions to take now. Each transition
   * fires exactly once. Multiple thresholds crossed at once fire in order.
   */
  advance(spentUsd: number): BudgetAction[] {
    const f = spentUsd / this.limit;
    const actions: BudgetAction[] = [];

    if (this.currentState === "ok" && f >= WARN_AT) {
      this.currentState = "warned";
      actions.push({ type: "warn" });
    }
    if (this.currentState === "warned" && f >= WRAP_AT) {
      this.currentState = "wrapping_up";
      actions.push({ type: "inject-wrapup", message: WRAPUP_MESSAGE });
    }
    if (this.currentState === "wrapping_up" && f >= KILL_AT) {
      this.currentState = "halted";
      actions.push({ type: "halt" });
    }
    return actions;
  }

  /** The turn that was running when wrap-up fired has ended. */
  onTurnComplete(): BudgetAction[] {
    if (this.currentState === "wrapping_up") {
      this.currentState = "halted";
      return [{ type: "halt" }];
    }
    return [];
  }

  /** /budget <newLimit>: raise (or lower) the cap and recompute state. */
  setLimit(newLimitUsd: number, spentUsd: number): void {
    if (!(newLimitUsd > 0)) throw new Error("budget limit must be > 0");
    this.limit = newLimitUsd;
    const f = spentUsd / this.limit;
    // Recompute from scratch; re-crossing a threshold later re-fires it.
    this.currentState = f >= WRAP_AT ? "wrapping_up" : f >= WARN_AT ? "warned" : "ok";
  }

  /** Tool calls are denied outright once halted (enforced in canUseTool). */
  get toolsBlocked(): boolean {
    return this.currentState === "halted";
  }
}
