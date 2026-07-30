// Resolve runtime config: prefer window.AEGIS_CONFIG (injected by Terraform at
// deploy time), fall back to Vite build-time env for local dev.

export interface AppConfig {
  apiUrl: string;
  region: string;
  clientId: string;
}

declare global {
  interface Window {
    AEGIS_CONFIG?: Partial<AppConfig>;
  }
}

export function getConfig(): AppConfig {
  const w = typeof window !== "undefined" ? window.AEGIS_CONFIG ?? {} : {};
  const env = import.meta.env;
  return {
    apiUrl: w.apiUrl || env.VITE_AEGIS_API_URL || "",
    region: w.region || env.VITE_AEGIS_REGION || "",
    clientId: w.clientId || env.VITE_AEGIS_CLIENT_ID || "",
  };
}

export function isConfigured(c: AppConfig): boolean {
  return Boolean(c.apiUrl && c.region && c.clientId);
}
