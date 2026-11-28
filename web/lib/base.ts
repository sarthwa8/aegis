// Prefix for files in /public when the site is served under a sub-path (GitHub Pages).
export const BASE = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
export const asset = (path: string) => `${BASE}${path}`;
