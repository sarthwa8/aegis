// Copies the CLI's pricing, transcript parsing and demo assets into the web
// app so the browser and the terminal compute identical numbers. Runs before
// dev and build (Vercel clones the whole repository, so ../src is present).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const web = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const repo = path.resolve(web, "..");

const sources = {
  "lib/shared/cost/pricing.ts": "src/cost/pricing.ts",
  "lib/shared/claudecode/transcript.ts": "src/claudecode/transcript.ts",
};
for (const [dest, src] of Object.entries(sources)) {
  const text = fs.readFileSync(path.join(repo, src), "utf8")
    // Bundlers resolve extensionless imports; the CLI's NodeNext-style ".js" suffixes aren't needed here.
    .replace(/(from\s+["'][^"']+)\.js(["'])/g, "$1$2");
  const out = path.join(web, dest);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, `// Generated from ${src} by scripts/sync-shared.mjs. Edit the original.\n${text}`);
}
for (const [dest, src] of Object.entries({ "public/demo.gif": "docs/demo.gif", "public/og.png": "docs/og.png" })) {
  // public/ holds only generated files, so it doesn't exist in a fresh clone.
  fs.mkdirSync(path.dirname(path.join(web, dest)), { recursive: true });
  fs.copyFileSync(path.join(repo, src), path.join(web, dest));
}
console.log("synced shared code and assets from the CLI");
