// `aegis login | logout | sync | policy` — the CLI half of the Team tier.
// Sync pushes the local hash-chained ledger to the org control plane; the
// server verifies the chain before recording, so team spend is trustworthy.

import { randomUUID } from "node:crypto";
import { createInterface } from "node:readline/promises";
import { loadCloudConfig, saveCloudConfig, clearCloudConfig, type CloudConfig } from "./config.js";
import { passwordLogin, validToken, pushBatch, fetchPolicy } from "./client.js";
import { selectUnsynced } from "./sync.js";
import { readRecords, verifyLedger } from "../cost/ledger.js";
import { LEDGER_FILE } from "../config/paths.js";

export interface LoginOpts {
  url?: string;
  region?: string;
  clientId?: string;
  org?: string;
  email?: string;
  password?: string;
}

export async function runLogin(opts: LoginOpts): Promise<number> {
  const url = opts.url ?? process.env.AEGIS_CLOUD_URL;
  const region = opts.region ?? process.env.AEGIS_COGNITO_REGION;
  const clientId = opts.clientId ?? process.env.AEGIS_COGNITO_CLIENT_ID;
  const orgId = opts.org ?? process.env.AEGIS_ORG;
  if (!url || !region || !clientId || !orgId) {
    console.error(
      "Missing connection details. Provide --url --region --client-id --org\n" +
        "(or AEGIS_CLOUD_URL / AEGIS_COGNITO_REGION / AEGIS_COGNITO_CLIENT_ID / AEGIS_ORG).\n" +
        "These come from your team's `terraform output`.",
    );
    return 1;
  }
  const email = opts.email ?? process.env.AEGIS_EMAIL ?? (await prompt("Email: "));
  const password = opts.password ?? process.env.AEGIS_CLOUD_PASSWORD ?? (await prompt("Password: ", true));

  try {
    const auth = await passwordLogin(region, clientId, email, password);
    const existing = loadCloudConfig();
    const cfg: CloudConfig = {
      url,
      region,
      clientId,
      orgId,
      developer: email,
      deviceId: existing?.deviceId ?? randomUUID(),
      idToken: auth.idToken,
      refreshToken: auth.refreshToken ?? existing?.refreshToken,
      expiresAt: auth.expiresAt,
      lastSyncedHash: existing?.lastSyncedHash,
    };
    saveCloudConfig(cfg);
    console.log(`Logged in as ${email} (org ${orgId}). Run \`aegis sync\` to push spend.`);
    return 0;
  } catch (err) {
    console.error(err instanceof Error ? err.message : String(err));
    return 1;
  }
}

export function runLogout(): number {
  clearCloudConfig();
  console.log("Logged out. Cloud credentials removed.");
  return 0;
}

export async function runSync(): Promise<number> {
  const cfg = loadCloudConfig();
  if (!cfg) {
    console.error("Not logged in to a team. Run `aegis login` first.");
    return 1;
  }

  // Never sync a locally-tampered ledger.
  const chain = verifyLedger(LEDGER_FILE);
  if (!chain.valid) {
    console.error(`Local ledger chain is broken at record ${chain.brokenAt}. Refusing to sync. Run \`aegis doctor\`.`);
    return 1;
  }

  let token: string;
  try {
    const t = await validToken(cfg);
    token = t.idToken;
    if (t.updated) saveCloudConfig({ ...cfg, ...t.updated });
  } catch (err) {
    console.error(err instanceof Error ? err.message : String(err));
    return 1;
  }

  const records = readRecords(LEDGER_FILE);

  // One automatic retry: if the server rejects our head, realign and re-push.
  for (let attempt = 0; attempt < 2; attempt++) {
    const current = loadCloudConfig() ?? cfg;
    const sel = selectUnsynced(records, current.lastSyncedHash);
    if (sel.records.length === 0) {
      console.log("Already up to date.");
      return 0;
    }

    const res = await pushBatch(current, token, sel.prevHead, sel.records);
    if (res.status === 200) {
      saveCloudConfig({ ...current, lastSyncedHash: res.newHead });
      console.log(`Synced ${res.accepted} record${res.accepted === 1 ? "" : "s"} to ${current.orgId}.`);
      return 0;
    }
    if (res.status === 409) {
      // Server is at a different head — realign our marker and retry once.
      saveCloudConfig({ ...current, lastSyncedHash: res.serverHead ?? undefined });
      if (attempt === 0) continue;
      console.error("Sync conflict: another device advanced the chain. Try again.");
      return 1;
    }
    console.error(`Sync failed (${res.status}): ${res.error ?? "unknown"}${res.brokenAt !== undefined ? ` at record ${res.brokenAt}` : ""}`);
    return 1;
  }
  return 1;
}

export async function runPolicy(): Promise<number> {
  const cfg = loadCloudConfig();
  if (!cfg) {
    console.error("Not logged in to a team. Run `aegis login` first.");
    return 1;
  }
  try {
    const t = await validToken(cfg);
    if (t.updated) saveCloudConfig({ ...cfg, ...t.updated });
    const policy = await fetchPolicy(cfg, t.idToken);
    console.log(`Org policy for ${cfg.orgId}:`);
    console.log(JSON.stringify(policy, null, 2));
    return 0;
  } catch (err) {
    console.error(err instanceof Error ? err.message : String(err));
    return 1;
  }
}

// --- tiny prompt helper (hidden input for passwords) ---
async function prompt(question: string, hidden = false): Promise<string> {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  if (hidden) {
    const out = process.stdout as NodeJS.WriteStream & { _writeToOutput?: (s: string) => void };
    const orig = out.write.bind(out);
    process.stdout.write(question);
    // Mute echo while typing.
    (out as unknown as { write: (s: string) => boolean }).write = (chunk: string) => {
      if (chunk.includes("\n") || chunk.includes("\r")) return orig(chunk);
      return true;
    };
    const answer = await rl.question("");
    (out as unknown as { write: typeof orig }).write = orig;
    process.stdout.write("\n");
    rl.close();
    return answer.trim();
  }
  const answer = await rl.question(question);
  rl.close();
  return answer.trim();
}
