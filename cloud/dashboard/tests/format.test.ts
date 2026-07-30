import { describe, expect, it } from "vitest";
import { formatUSD, formatTokens, barWidths, dimensionLabel, shortProject } from "../src/lib/format.js";
import { needsRefresh, decodeJwtClaims } from "../src/lib/auth.js";

describe("format", () => {
  it("formats USD by magnitude", () => {
    expect(formatUSD(0.0123)).toBe("$0.0123");
    expect(formatUSD(1.5)).toBe("$1.50");
    expect(formatUSD(2500)).toBe("$2,500");
  });

  it("formats token counts", () => {
    expect(formatTokens(950)).toBe("950");
    expect(formatTokens(1500)).toBe("1.5k");
    expect(formatTokens(2_400_000)).toBe("2.4M");
  });

  it("scales bar widths to the largest value", () => {
    expect(barWidths([1, 2, 4])).toEqual([25, 50, 100]);
    expect(barWidths([0, 0])).toEqual([0, 0]);
  });

  it("labels dimensions and shortens project paths", () => {
    expect(dimensionLabel("developer")).toBe("Developer");
    expect(shortProject("/home/u/my-app/")).toBe("my-app");
  });
});

describe("auth pure helpers", () => {
  it("flags a token within 60s of expiry for refresh", () => {
    const now = 1_000_000;
    expect(needsRefresh(now + 120_000, now)).toBe(false);
    expect(needsRefresh(now + 30_000, now)).toBe(true);
    expect(needsRefresh(now - 1, now)).toBe(true);
  });

  it("decodes org and role from JWT claims", () => {
    const payload = { email: "a@co", "custom:orgId": "acme", "custom:role": "admin" };
    const b64 = Buffer.from(JSON.stringify(payload)).toString("base64url");
    const token = `header.${b64}.sig`;
    const id = decodeJwtClaims(token);
    expect(id).toEqual({ email: "a@co", orgId: "acme", role: "admin" });
  });

  it("defaults role to developer when absent", () => {
    const b64 = Buffer.from(JSON.stringify({ email: "b@co", "custom:orgId": "x" })).toString("base64url");
    expect(decodeJwtClaims(`h.${b64}.s`).role).toBe("developer");
  });
});
