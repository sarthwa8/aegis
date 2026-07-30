// Typed client for the Team-tier API. Every call carries a fresh ID token.

import { getConfig } from "./config.js";
import { getValidToken } from "./auth.js";

export interface RollupRow {
  key: string;
  costUsd: number;
  turns: number;
  inputTokens: number;
  outputTokens: number;
}

export interface ReportResponse {
  org: string;
  by: string;
  windowDays: number | null;
  totalUsd: number;
  rows: RollupRow[];
}

export interface OrgPolicy {
  perSessionCapUsd?: number;
  perDeveloperDailyCapUsd?: number;
  modelAllowlist?: string[];
  modelBlocklist?: string[];
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const { apiUrl } = getConfig();
  const token = await getValidToken();
  const res = await fetch(`${apiUrl.replace(/\/$/, "")}${path}`, {
    ...init,
    headers: { ...(init?.headers ?? {}), authorization: `Bearer ${token}`, "content-type": "application/json" },
  });
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) throw new Error((json.error as string) || `Request failed (${res.status})`);
  return json as T;
}

export function getReport(by: string, days?: number): Promise<ReportResponse> {
  const q = new URLSearchParams({ by });
  if (days) q.set("days", String(days));
  return call<ReportResponse>(`/v1/report?${q.toString()}`);
}

export function getPolicy(): Promise<{ org: string; policy: OrgPolicy }> {
  return call(`/v1/policy`);
}

export function putPolicy(policy: OrgPolicy): Promise<{ org: string; policy: OrgPolicy }> {
  return call(`/v1/policy`, { method: "PUT", body: JSON.stringify(policy) });
}
