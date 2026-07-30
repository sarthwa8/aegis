// Cloud (Team tier) connection + auth state, stored at ~/.aegis/cloud.json with
// 0600 perms. Holds the API URL, Cognito client info, the developer's tokens,
// and the last chain hash we successfully synced. Tokens never touch logs.

import fs from "node:fs";
import { z } from "zod";
import { CLOUD_FILE, ensureAegisDir } from "../config/paths.js";
import { readValidated } from "../config/io.js";

export const CloudConfigSchema = z.object({
  url: z.string().url(),
  region: z.string().min(1),
  clientId: z.string().min(1),
  orgId: z.string().min(1),
  developer: z.string().min(1),
  deviceId: z.string().min(1),
  idToken: z.string().optional(),
  refreshToken: z.string().optional(),
  expiresAt: z.number().optional(), // epoch ms
  lastSyncedHash: z.string().optional(),
});
export type CloudConfig = z.infer<typeof CloudConfigSchema>;

export function loadCloudConfig(): CloudConfig | undefined {
  return readValidated(CLOUD_FILE, CloudConfigSchema);
}

export function saveCloudConfig(cfg: CloudConfig): void {
  ensureAegisDir();
  // Write with restrictive perms — this file holds refresh tokens.
  fs.writeFileSync(CLOUD_FILE, JSON.stringify(cfg, null, 2), { encoding: "utf8", mode: 0o600 });
  try {
    fs.chmodSync(CLOUD_FILE, 0o600);
  } catch {
    // best effort on platforms without POSIX perms
  }
}

export function clearCloudConfig(): void {
  try {
    fs.rmSync(CLOUD_FILE, { force: true });
  } catch {
    // nothing to clear
  }
}
