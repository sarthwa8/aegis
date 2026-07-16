import { describe, expect, it } from "vitest";
import { diffLines, toolDiff } from "../src/ui/diff.js";

describe("diffLines", () => {
  it("keeps unchanged lines as context", () => {
    const d = diffLines("a\nb\nc", "a\nB\nc");
    expect(d).toEqual([
      { sign: " ", text: "a" },
      { sign: "-", text: "b" },
      { sign: "+", text: "B" },
      { sign: " ", text: "c" },
    ]);
  });

  it("handles pure insertion", () => {
    const d = diffLines("a\nc", "a\nb\nc");
    expect(d.filter((l) => l.sign === "+")).toEqual([{ sign: "+", text: "b" }]);
    expect(d.filter((l) => l.sign === "-")).toEqual([]);
  });

  it("handles pure deletion", () => {
    const d = diffLines("a\nb\nc", "a\nc");
    expect(d.filter((l) => l.sign === "-")).toEqual([{ sign: "-", text: "b" }]);
  });
});

describe("toolDiff", () => {
  it("diffs an Edit call", () => {
    const d = toolDiff("Edit", { file_path: "x.ts", old_string: "const x = 1", new_string: "const x = 2" });
    expect(d?.file).toBe("x.ts");
    expect(d?.lines).toEqual([
      { sign: "-", text: "const x = 1" },
      { sign: "+", text: "const x = 2" },
    ]);
  });

  it("renders a Write as all additions", () => {
    const d = toolDiff("Write", { file_path: "n.txt", content: "line1\nline2" });
    expect(d?.lines).toEqual([
      { sign: "+", text: "line1" },
      { sign: "+", text: "line2" },
    ]);
  });

  it("stacks MultiEdit edits", () => {
    const d = toolDiff("MultiEdit", {
      file_path: "x.ts",
      edits: [
        { old_string: "a", new_string: "A" },
        { old_string: "b", new_string: "B" },
      ],
    });
    expect(d?.lines.filter((l) => l.sign === "+").map((l) => l.text)).toEqual(["A", "B"]);
  });

  it("truncates a huge write and flags it", () => {
    const content = Array.from({ length: 100 }, (_, i) => `line ${i}`).join("\n");
    const d = toolDiff("Write", { file_path: "big.txt", content }, 10);
    expect(d?.lines).toHaveLength(10);
    expect(d?.truncated).toBe(true);
  });

  it("returns null for a non-file tool", () => {
    expect(toolDiff("Bash", { command: "ls" })).toBeNull();
  });
});
