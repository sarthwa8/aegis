// A deterministic sample Penny ledger, so the Spend Explorer shows something
// real-shaped before anyone drops in their own files. Clearly labeled as
// sample data in the UI. The hash chain is built for real, so verification runs.

import { costUSD } from "./shared/cost/pricing";
import { GENESIS_HASH, computeHash } from "./hashchain";

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

const PROJECTS = ["~/code/checkout-api", "~/code/web-app", "~/code/data-pipeline"];
const MODELS = ["claude-opus-5-5", "claude-sonnet-5-5", "claude-sonnet-5-5", "claude-haiku-5-5"];

export async function sampleLedger(now = new Date()): Promise<string> {
  const r = rng(42);
  const lines: string[] = [];
  let prev = GENESIS_HASH;
  for (let d = 27; d >= 0; d--) {
    const sessionsToday = r() < 0.25 ? 0 : 1 + Math.floor(r() * 3);
    for (let s = 0; s < sessionsToday; s++) {
      const project = PROJECTS[Math.floor(r() * PROJECTS.length)];
      const model = MODELS[Math.floor(r() * MODELS.length)];
      const sessionId = `sample-${d}-${s}`;
      const turns = 2 + Math.floor(r() * 9);
      let context = 18_000 + Math.floor(r() * 8_000);
      for (let t = 0; t < turns; t++) {
        const ts = new Date(now.getTime() - d * 86_400_000 + (9 + s * 3) * 3_600_000 + t * 240_000).toISOString();
        const fresh = 800 + Math.floor(r() * 4_000);
        const usage = { input: 400 + Math.floor(r() * 900), output: 300 + Math.floor(r() * 2_200), cacheRead: context, cacheWrite: fresh };
        context += fresh;
        const rec = {
          ts,
          projectDir: project,
          sessionId,
          model,
          usage,
          costUsd: costUSD(model, { inputTokens: usage.input, outputTokens: usage.output, cacheReadTokens: usage.cacheRead, cacheWriteTokens: usage.cacheWrite }),
        };
        const hash = await computeHash(rec, prev);
        lines.push(JSON.stringify({ v: 1, ...rec, prevHash: prev, hash }));
        prev = hash;
      }
    }
  }
  return lines.join("\n") + "\n";
}
