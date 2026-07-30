// Runtime configuration. In a real deployment, Terraform overwrites this file
// in S3 with the actual API URL, Cognito region, and web client id — so the
// static bundle is built once and configured per-environment. Placeholders
// here are used by `npm run dev` locally (override via .env: VITE_AEGIS_*).
window.AEGIS_CONFIG = {
  apiUrl: "",
  region: "",
  clientId: "",
};
