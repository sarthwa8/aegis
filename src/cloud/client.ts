// Thin HTTP client for the Team-tier API. Cognito auth uses the public
// USER_PASSWORD_AUTH / REFRESH_TOKEN_AUTH flows via the Cognito IDP JSON API —
// no AWS SDK dependency in the CLI. All calls carry the Cognito ID token.

import type { CloudConfig } from "./config.js";
import type { LedgerRecord } from "../cost/ledger.js";

interface AuthResult {
  idToken: string;
  refreshToken?: string;
  expiresAt: number;
}

function cognitoUrl(region: string): string {
  return `https://cognito-idp.${region}.amazonaws.com/`;
}

async function cognito(region: string, target: string, body: unknown): Promise<Record<string, unknown>> {
  const res = await fetch(cognitoUrl(region), {
    method: "POST",
    headers: {
      "content-type": "application/x-amz-json-1.1",
      "x-amz-target": `AWSCognitoIdentityProviderService.${target}`,
    },
    body: JSON.stringify(body),
  });
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    const msg = (json.message as string) || (json.__type as string) || `HTTP ${res.status}`;
    throw new Error(`Cognito ${target} failed: ${msg}`);
  }
  return json;
}

function readAuthResult(json: Record<string, unknown>): AuthResult {
  const r = json.AuthenticationResult as Record<string, unknown> | undefined;
  if (!r?.IdToken) throw new Error("No ID token in Cognito response (is the user confirmed?).");
  const expiresIn = typeof r.ExpiresIn === "number" ? r.ExpiresIn : 3600;
  return {
    idToken: r.IdToken as string,
    refreshToken: r.RefreshToken as string | undefined,
    expiresAt: Date.now() + expiresIn * 1000,
  };
}

export async function passwordLogin(
  region: string,
  clientId: string,
  email: string,
  password: string,
): Promise<AuthResult> {
  const json = await cognito(region, "InitiateAuth", {
    AuthFlow: "USER_PASSWORD_AUTH",
    ClientId: clientId,
    AuthParameters: { USERNAME: email, PASSWORD: password },
  });
  return readAuthResult(json);
}

export async function refreshLogin(
  region: string,
  clientId: string,
  refreshToken: string,
): Promise<AuthResult> {
  const json = await cognito(region, "InitiateAuth", {
    AuthFlow: "REFRESH_TOKEN_AUTH",
    ClientId: clientId,
    AuthParameters: { REFRESH_TOKEN: refreshToken },
  });
  const result = readAuthResult(json);
  // Refresh flow doesn't return a new refresh token; keep the old one.
  return { ...result, refreshToken };
}

/** Return a valid ID token, refreshing if it's within 60s of expiry. */
export async function validToken(cfg: CloudConfig): Promise<{ idToken: string; updated?: Partial<CloudConfig> }> {
  const fresh = cfg.idToken && cfg.expiresAt && cfg.expiresAt - Date.now() > 60_000;
  if (fresh) return { idToken: cfg.idToken as string };
  if (!cfg.refreshToken) throw new Error("Session expired. Run `penny login` again.");
  const r = await refreshLogin(cfg.region, cfg.clientId, cfg.refreshToken);
  return { idToken: r.idToken, updated: { idToken: r.idToken, expiresAt: r.expiresAt } };
}

export interface IngestResult {
  status: number;
  accepted?: number;
  newHead?: string;
  serverHead?: string | null;
  error?: string;
  brokenAt?: number;
}

export async function pushBatch(
  cfg: CloudConfig,
  idToken: string,
  prevHead: string,
  records: LedgerRecord[],
): Promise<IngestResult> {
  const batch = {
    orgId: cfg.orgId,
    deviceId: cfg.deviceId,
    developer: cfg.developer,
    prevHead,
    records: records.map((r) => ({
      ts: r.ts,
      projectDir: r.projectDir,
      sessionId: r.sessionId,
      model: r.model,
      usage: r.usage,
      costUsd: r.costUsd,
      prevHash: r.prevHash,
      hash: r.hash,
    })),
  };
  const res = await fetch(`${cfg.url.replace(/\/$/, "")}/v1/ingest`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${idToken}` },
    body: JSON.stringify(batch),
  });
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  return {
    status: res.status,
    accepted: json.accepted as number | undefined,
    newHead: json.newHead as string | undefined,
    serverHead: (json.serverHead as string | undefined) ?? null,
    error: json.error as string | undefined,
    brokenAt: json.brokenAt as number | undefined,
  };
}

export async function fetchPolicy(cfg: CloudConfig, idToken: string): Promise<Record<string, unknown>> {
  const res = await fetch(`${cfg.url.replace(/\/$/, "")}/v1/policy`, {
    headers: { authorization: `Bearer ${idToken}` },
  });
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) throw new Error((json.error as string) || `HTTP ${res.status}`);
  return (json.policy as Record<string, unknown>) ?? {};
}
