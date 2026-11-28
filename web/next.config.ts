import type { NextConfig } from "next";

// Every page is static, so the site exports to plain files: Vercel serves them
// at the root, and the GitHub Pages workflow builds the same app under /aegis.
const basePath = process.env.PAGES_BASE_PATH || undefined;

const config: NextConfig = {
  output: "export",
  trailingSlash: true,
  basePath,
  env: { NEXT_PUBLIC_BASE_PATH: basePath ?? "" },
  reactStrictMode: true,
  poweredByHeader: false,
};

export default config;
