import { defineConfig } from "tsup";

export default defineConfig({
  entry: {
    ingest: "src/handlers/ingest.ts",
    report: "src/handlers/report.ts",
    policy: "src/handlers/policy.ts",
  },
  format: ["esm"],
  platform: "node",
  target: "node20",
  clean: true,
  // Emit .mjs so Lambda's nodejs20.x runtime loads each handler as ESM
  // (matching the `export const handler`), regardless of package.json.
  outExtension: () => ({ js: ".mjs" }),
  // The AWS SDK v3 ships in the Lambda runtime — don't bundle it. Everything
  // else (notably zod, which is NOT in the runtime) gets bundled in.
  external: ["@aws-sdk/client-dynamodb", "@aws-sdk/lib-dynamodb"],
});
