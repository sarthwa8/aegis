import { describe, expect, it } from "vitest";
import { BudgetGovernor } from "../src/cost/budget.js";

describe("BudgetGovernor", () => {
  it("stays ok below 80%", () => {
    const g = new BudgetGovernor(1.0);
    expect(g.advance(0.5)).toEqual([]);
    expect(g.state).toBe("ok");
  });

  it("warns exactly once at 80%", () => {
    const g = new BudgetGovernor(1.0);
    expect(g.advance(0.85)).toEqual([{ type: "warn" }]);
    expect(g.advance(0.9)).toEqual([]); // no double-fire
    expect(g.state).toBe("warned");
  });

  it("fires warn and wrap-up together when jumping past both thresholds", () => {
    const g = new BudgetGovernor(1.0);
    const actions = g.advance(1.05);
    expect(actions.map((a) => a.type)).toEqual(["warn", "inject-wrapup"]);
    expect(g.state).toBe("wrapping_up");
  });

  it("halts when the wrap-up turn completes", () => {
    const g = new BudgetGovernor(1.0);
    g.advance(1.0);
    expect(g.state).toBe("wrapping_up");
    expect(g.onTurnComplete()).toEqual([{ type: "halt" }]);
    expect(g.state).toBe("halted");
    expect(g.toolsBlocked).toBe(true);
  });

  it("halts mid-turn at the 120% escape hatch", () => {
    const g = new BudgetGovernor(1.0);
    g.advance(1.0);
    expect(g.advance(1.25)).toEqual([{ type: "halt" }]);
    expect(g.state).toBe("halted");
  });

  it("onTurnComplete is a no-op outside wrapping_up", () => {
    const g = new BudgetGovernor(1.0);
    expect(g.onTurnComplete()).toEqual([]);
    g.advance(0.85);
    expect(g.onTurnComplete()).toEqual([]);
  });

  it("raising the limit recomputes state downward", () => {
    const g = new BudgetGovernor(1.0);
    g.advance(1.0);
    g.onTurnComplete(); // halted
    g.setLimit(10.0, 1.0); // now at 10% of the new limit
    expect(g.state).toBe("ok");
    expect(g.toolsBlocked).toBe(false);
    // and thresholds re-fire on the way back up
    expect(g.advance(8.5).map((a) => a.type)).toEqual(["warn"]);
  });

  it("rejects nonsensical limits", () => {
    expect(() => new BudgetGovernor(0)).toThrow();
    const g = new BudgetGovernor(1.0);
    expect(() => g.setLimit(-1, 0)).toThrow();
  });
});
