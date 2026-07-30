import { describe, expect, it } from "vitest";
import { evaluatePolicy, OrgPolicySchema, type OrgPolicy } from "../src/domain/policy.js";

const ctx = { model: "claude-sonnet-5", sessionSpendUsd: 0.2, developerDailySpendUsd: 1.0 };

describe("evaluatePolicy", () => {
  it("allows when nothing is configured", () => {
    expect(evaluatePolicy({}, ctx).allowed).toBe(true);
  });

  it("blocks a blocklisted model", () => {
    const r = evaluatePolicy({ modelBlocklist: ["claude-sonnet-5"] }, ctx);
    expect(r.allowed).toBe(false);
    expect(r.violations[0].code).toBe("model_blocked");
  });

  it("blocks a model absent from the allowlist", () => {
    const r = evaluatePolicy({ modelAllowlist: ["claude-haiku-4-5"] }, ctx);
    expect(r.violations[0].code).toBe("model_not_allowed");
  });

  it("allows a model on the allowlist", () => {
    expect(evaluatePolicy({ modelAllowlist: ["claude-sonnet-5"] }, ctx).allowed).toBe(true);
  });

  it("blocklist takes precedence over allowlist", () => {
    const r = evaluatePolicy({ modelAllowlist: ["claude-sonnet-5"], modelBlocklist: ["claude-sonnet-5"] }, ctx);
    expect(r.violations.some((v) => v.code === "model_blocked")).toBe(true);
  });

  it("enforces the per-session cap including pending spend", () => {
    const r = evaluatePolicy({ perSessionCapUsd: 0.25 }, { ...ctx, sessionSpendUsd: 0.2, pendingUsd: 0.1 });
    expect(r.violations.some((v) => v.code === "session_cap")).toBe(true);
  });

  it("enforces the per-developer daily cap", () => {
    const r = evaluatePolicy({ perDeveloperDailyCapUsd: 1.0 }, { ...ctx, developerDailySpendUsd: 1.0, pendingUsd: 0.05 });
    expect(r.violations.some((v) => v.code === "daily_cap")).toBe(true);
  });

  it("stacks multiple violations", () => {
    const policy: OrgPolicy = { perSessionCapUsd: 0.1, modelBlocklist: ["claude-sonnet-5"] };
    const r = evaluatePolicy(policy, ctx);
    expect(r.violations.length).toBeGreaterThanOrEqual(2);
    expect(r.allowed).toBe(false);
  });

  it("validates a policy document", () => {
    expect(OrgPolicySchema.safeParse({ perSessionCapUsd: 5, modelAllowlist: ["a"] }).success).toBe(true);
    expect(OrgPolicySchema.safeParse({ perSessionCapUsd: -1 }).success).toBe(false);
  });
});
