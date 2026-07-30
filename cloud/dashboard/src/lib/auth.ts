// Browser-side Cognito auth, mirroring the CLI: direct InitiateAuth /
// REFRESH_TOKEN_AUTH against the IDP JSON API (no Amplify). Tokens live in
// localStorage. The pure bits (expiry decision, JWT claim decode) are tested.

import { getConfig } from "./config.js";

const KEY = "aegis.session";

export interface Session {
  idToken: string;
  refreshToken: string;
  expiresAt: number; // epoch ms
}

export interface Identity {
  email: string;
  orgId: string;
  role: string;
}

// --- pure helpers (tested) ---

export function needsRefresh(expiresAt: number, nowMs: number): boolean {
  return expiresAt - nowMs <= 60_000; // refresh within 60s of expiry
}

export function decodeJwtClaims(idToken: string): Identity {
  const part = idToken.split(".")[1] ?? "";
  const b64 = part.replace(/-/g, "+").replace(/_/g, "/");
  const json = typeof atob === "function" ? atob(b64) : Buffer.from(b64, "base64").toString("utf8");
  const claims = JSON.parse(json) as Record<string, unknown>;
  return {
    email: str(claims["email"]) || str(claims["cognito:username"]),
    orgId: str(claims["custom:orgId"]),
    role: str(claims["custom:role"]) || "developer",
  };
}

function str(v: unknown): string {
  return typeof v === "string" ? v : "";
}

// --- storage ---

export function loadSession(): Session | null {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as Session) : null;
  } catch {
    return null;
  }
}

function saveSession(s: Session): void {
  localStorage.setItem(KEY, JSON.stringify(s));
}

export function logout(): void {
  localStorage.removeItem(KEY);
}

// --- Cognito calls ---

async function cognito(target: string, body: unknown): Promise<Record<string, unknown>> {
  const { region } = getConfig();
  const res = await fetch(`https://cognito-idp.${region}.amazonaws.com/`, {
    method: "POST",
    headers: {
      "content-type": "application/x-amz-json-1.1",
      "x-amz-target": `AWSCognitoIdentityProviderService.${target}`,
    },
    body: JSON.stringify(body),
  });
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) throw new Error((json.message as string) || (json.__type as string) || `HTTP ${res.status}`);
  return json;
}

function toSession(json: Record<string, unknown>, priorRefresh?: string): Session {
  const r = json.AuthenticationResult as Record<string, unknown> | undefined;
  if (!r?.IdToken) throw new Error("No ID token returned.");
  const expiresIn = typeof r.ExpiresIn === "number" ? r.ExpiresIn : 3600;
  return {
    idToken: r.IdToken as string,
    refreshToken: (r.RefreshToken as string | undefined) ?? priorRefresh ?? "",
    expiresAt: Date.now() + expiresIn * 1000,
  };
}

export async function login(email: string, password: string): Promise<Session> {
  const { clientId } = getConfig();
  const json = await cognito("InitiateAuth", {
    AuthFlow: "USER_PASSWORD_AUTH",
    ClientId: clientId,
    AuthParameters: { USERNAME: email, PASSWORD: password },
  });
  const s = toSession(json);
  saveSession(s);
  return s;
}

async function refresh(session: Session): Promise<Session> {
  const { clientId } = getConfig();
  const json = await cognito("InitiateAuth", {
    AuthFlow: "REFRESH_TOKEN_AUTH",
    ClientId: clientId,
    AuthParameters: { REFRESH_TOKEN: session.refreshToken },
  });
  const s = toSession(json, session.refreshToken);
  saveSession(s);
  return s;
}

/** A valid ID token, refreshing transparently. Throws if not logged in. */
export async function getValidToken(): Promise<string> {
  let s = loadSession();
  if (!s) throw new Error("Not signed in.");
  if (needsRefresh(s.expiresAt, Date.now())) {
    if (!s.refreshToken) throw new Error("Session expired. Sign in again.");
    s = await refresh(s);
  }
  return s.idToken;
}

export function currentIdentity(): Identity | null {
  const s = loadSession();
  if (!s) return null;
  try {
    return decodeJwtClaims(s.idToken);
  } catch {
    return null;
  }
}
