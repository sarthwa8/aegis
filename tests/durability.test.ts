// "Trust the ledger" guarantees: validated reads fail loud, atomic writes and
// the advisory lock survive concurrency, torn ledger lines are quarantined not
// fatal, and the legacy sessions format migrates transparently.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { z } from "zod";
import { readValidated, writeAtomic, withLock } from "../src/config/io.js";
import { ConfigError } from "../src/config/schema.js";
import {
  appendRecord,
  readLedger,
  repairLedger,
  verifyLedger,
  type LedgerRecord,
} from "../src/cost/ledger.js";

let dir: string;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "penny-test-"));
});
afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

const Schema = z.object({ n: z.number() });

describe("readValidated", () => {
  it("returns undefined for a missing file", () => {
    expect(readValidated(path.join(dir, "nope.json"), Schema)).toBeUndefined();
  });

  it("throws ConfigError on malformed JSON", () => {
    const f = path.join(dir, "bad.json");
    fs.writeFileSync(f, "{not json");
    expect(() => readValidated(f, Schema)).toThrow(ConfigError);
  });

  it("throws ConfigError on schema violation", () => {
    const f = path.join(dir, "wrong.json");
    fs.writeFileSync(f, JSON.stringify({ n: "not a number" }));
    expect(() => readValidated(f, Schema)).toThrow(ConfigError);
  });

  it("returns validated data on success", () => {
    const f = path.join(dir, "ok.json");
    fs.writeFileSync(f, JSON.stringify({ n: 42 }));
    expect(readValidated(f, Schema)).toEqual({ n: 42 });
  });
});

describe("writeAtomic", () => {
  it("writes then renames, leaving no temp files behind", () => {
    const f = path.join(dir, "out.json");
    writeAtomic(f, "hello");
    expect(fs.readFileSync(f, "utf8")).toBe("hello");
    expect(fs.readdirSync(dir).filter((n) => n.includes(".tmp"))).toHaveLength(0);
  });
});

describe("withLock", () => {
  it("runs the critical section and releases the lock", () => {
    const f = path.join(dir, "locked.json");
    const result = withLock(f, () => {
      expect(fs.existsSync(`${f}.lock`)).toBe(true);
      return 7;
    });
    expect(result).toBe(7);
    expect(fs.existsSync(`${f}.lock`)).toBe(false);
  });

  it("reclaims a stale lock", () => {
    const f = path.join(dir, "stale.json");
    fs.writeFileSync(`${f}.lock`, "999999"); // orphaned lock from a dead pid
    // Force it stale by backdating mtime.
    const old = Date.now() / 1000 - 60;
    fs.utimesSync(`${f}.lock`, old, old);
    const result = withLock(f, () => "recovered", { staleMs: 1000, retries: 3 });
    expect(result).toBe("recovered");
  });
});

describe("ledger durability", () => {
  const rec = (cost: number): LedgerRecord => ({
    ts: new Date().toISOString(),
    projectDir: "/p",
    sessionId: "s1",
    model: "claude-haiku-4-5",
    usage: { input: 1, output: 1, cacheRead: 0, cacheWrite: 0 },
    costUsd: cost,
  });

  it("stamps a schema version on append", () => {
    const f = path.join(dir, "ledger.jsonl");
    appendRecord(f, rec(0.01));
    const line = JSON.parse(fs.readFileSync(f, "utf8").trim());
    expect(line.v).toBeGreaterThanOrEqual(1);
  });

  it("quarantines torn/corrupt lines instead of failing", () => {
    const f = path.join(dir, "ledger.jsonl");
    appendRecord(f, rec(0.01));
    fs.appendFileSync(f, '{"ts":"x","costUsd":' ); // torn trailing line, no newline
    appendRecord(f, rec(0.02));
    const { records, skipped } = readLedger(f);
    expect(records).toHaveLength(2);
    expect(skipped).toBe(1);
  });

  it("repairLedger rewrites the file dropping corrupt lines", () => {
    const f = path.join(dir, "ledger.jsonl");
    appendRecord(f, rec(0.01));
    fs.appendFileSync(f, "garbage\n");
    appendRecord(f, rec(0.02));
    const removed = repairLedger(f);
    expect(removed).toBe(1);
    const { records, skipped } = readLedger(f);
    expect(records).toHaveLength(2);
    expect(skipped).toBe(0);
  });

  it("keeps the chain valid on a ledger larger than the tail window", () => {
    const f = path.join(dir, "ledger.jsonl");
    for (let i = 0; i < 400; i++) appendRecord(f, rec(0.001 * i));
    expect(fs.statSync(f).size).toBeGreaterThan(64 * 1024);
    const chain = verifyLedger(f);
    expect(chain).toMatchObject({ valid: true, chainedCount: 400 });
  });

  it("keeps the chain valid when several processes append at once", async () => {
    const f = path.join(dir, "ledger.jsonl");
    const ledgerModule = path.resolve(__dirname, "../src/cost/ledger.ts");
    const worker = path.join(dir, "worker.mts");
    fs.writeFileSync(
      worker,
      `import { appendRecord } from ${JSON.stringify(pathToFileURL(ledgerModule).href)};
for (let i = 0; i < 25; i++) {
  appendRecord(${JSON.stringify(f)}, {
    ts: new Date().toISOString(), projectDir: "/p", sessionId: "w" + process.pid, model: "claude-haiku-4-5",
    usage: { input: 1, output: 1, cacheRead: 0, cacheWrite: 0 }, costUsd: 0.001,
  });
}
`,
    );
    const runs = Array.from({ length: 4 }, () =>
      new Promise<number>((resolve, reject) => {
        const child = spawn(process.execPath, ["--import", "tsx", worker], { stdio: "inherit" });
        child.on("error", reject);
        child.on("exit", (code) => resolve(code ?? 1));
      }),
    );
    expect(await Promise.all(runs)).toEqual([0, 0, 0, 0]);
    const chain = verifyLedger(f);
    expect(chain).toMatchObject({ valid: true, chainedCount: 100 });
  }, 30_000);
});
