import { describe, expect, it } from "vitest";
import { parsePositiveInt, parseUsd } from "../src/args.js";

describe("parseUsd", () => {
  it.each([
    ["5", 5],
    ["0.50", 0.5],
    ["$5", 5],
    ["$1.25", 1.25],
    [".75", 0.75],
    [" 2 ", 2],
  ])("accepts %j", (raw, expected) => {
    expect(parseUsd(raw)).toBe(expected);
  });

  it.each(["0", "-1", "abc", "", "5usd", "1e3", "NaN", "Infinity", "$", "1.2.3"])(
    "rejects %j instead of silently running unbudgeted",
    (raw) => {
      expect(() => parseUsd(raw)).toThrow(/positive dollar amount/);
    },
  );
});

describe("parsePositiveInt", () => {
  it("accepts whole numbers", () => expect(parsePositiveInt("15")).toBe(15));
  it.each(["0", "-3", "2.5", "x"])("rejects %j", (raw) => {
    expect(() => parsePositiveInt(raw)).toThrow();
  });
});
