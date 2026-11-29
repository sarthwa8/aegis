import path from "node:path";
import { describe, expect, it } from "vitest";
import { aiEditedFiles } from "../src/blame.js";
import { describeAge } from "../src/crossHandoff.js";
import type { AgentSessionInfo } from "../src/agents/index.js";

const session = (over: Partial<AgentSessionInfo>): AgentSessionInfo =>
  ({ agent: "claude-code", id: "s", cwd: "/work/app", edits: [], ...over }) as AgentSessionInfo;

describe("aiEditedFiles", () => {
  const sessions = [
    session({
      id: "a",
      edits: [
        { file: "src/a.ts", added: [], ts: "2026-11-01T10:00:00Z", prompt: "" },
        { file: "src/a.ts", added: [], ts: "2026-11-03T10:00:00Z", prompt: "" },
        { file: "/elsewhere/x.ts", added: [], ts: "2026-11-05T10:00:00Z", prompt: "" },
      ],
    }),
    session({ id: "b", agent: "codex", edits: [{ file: "src/b.ts", added: [], ts: "2026-11-04T10:00:00Z", prompt: "" }] }),
    session({ id: "c", edits: [{ file: "src/deleted.ts", added: [], ts: "2026-11-06T10:00:00Z", prompt: "" }] }),
  ];
  const exists = (abs: string) => !abs.endsWith("deleted.ts");

  it("lists files in the folder that still exist, newest first, with edit counts", () => {
    const out = aiEditedFiles(sessions, "/work/app", exists);
    expect(out.map((f) => f.file)).toEqual([path.join("src", "b.ts"), path.join("src", "a.ts")]);
    expect(out[0].agent).toBe("codex");
    expect(out[1].edits).toBe(2);
  });

  it("is empty for a folder no agent touched", () => {
    expect(aiEditedFiles(sessions, "/work/other", exists)).toEqual([]);
  });
});

describe("describeAge", () => {
  const now = new Date(2026, 10, 29, 15, 0);
  it("counts calendar days", () => {
    expect(describeAge(new Date(2026, 10, 29, 1, 0).toISOString(), now)).toEqual({ days: 0, text: "today" });
    expect(describeAge(new Date(2026, 10, 28, 23, 0).toISOString(), now)).toEqual({ days: 1, text: "yesterday" });
    expect(describeAge(new Date(2026, 9, 9, 14, 0).toISOString(), now)).toEqual({ days: 51, text: "51 days ago" });
  });
});

import { shellFileWrites } from "../src/agents/shellWrites.js";

describe("shellFileWrites", () => {
  it("reads cat heredocs, following cd", () => {
    const cmd = "cd /r/server/src && cat > config.js <<'EOF'\nexport const a = 1;\nexport const b = 2;\nEOF";
    expect(shellFileWrites(cmd, "/r")).toEqual([{ file: path.resolve("/r/server/src/config.js"), added: ["export const a = 1;", "export const b = 2;"] }]);
  });

  it("handles redirect-after-heredoc, tee, and several files in one command", () => {
    const cmd = 'mkdir -p x && cat <<EOF > x/a.txt\nalpha line\nEOF\ntee "b c.md" <<-END\n\tbeta line\nEND';
    expect(shellFileWrites(cmd, "/r").map((w) => w.file)).toEqual([path.resolve("/r/x/a.txt"), path.resolve("/r/b c.md")]);
  });

  it("reads python replace scripts as edits", () => {
    const cmd = "python3 - <<'EOF'\np='seed.js'\ns=open(p).read()\ns=s.replace(\"\"\"old line\"\"\",\"\"\"old line\nnew line here\"\"\")\nopen(p,'w').write(s)\nEOF";
    expect(shellFileWrites(cmd, "/r")).toEqual([{ file: path.resolve("/r/seed.js"), added: ["new line here"] }]);
  });

  it("ignores heredocs that don't write files", () => {
    expect(shellFileWrites("node --input-type=module <<'EOF'\nconsole.log(1)\nEOF", "/r")).toEqual([]);
    expect(shellFileWrites("git commit -F - <<'EOF'\nmessage\nEOF", "/r")).toEqual([]);
  });
});
