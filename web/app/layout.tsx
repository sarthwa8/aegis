import type { Metadata, Viewport } from "next";
import { JetBrains_Mono, Schibsted_Grotesk } from "next/font/google";
import { SiteFooter, SiteHeader } from "./components/Chrome";
import ClickSpark from "./components/rb/ClickSpark";
import "./globals.css";

const sans = Schibsted_Grotesk({ subsets: ["latin"], variable: "--font-sans", display: "swap" });
const mono = JetBrains_Mono({ subsets: ["latin"], variable: "--font-mono", display: "swap" });

const site =
  process.env.SITE_URL ??
  (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "https://penny-code.vercel.app");

export const metadata: Metadata = {
  metadataBase: new URL(site),
  title: { default: "Penny — the companion for your AI coding agents", template: "%s · Penny" },
  description:
    "Penny works alongside Claude Code, Codex and other coding agents: see what they used, which lines they wrote, keep them on one set of project rules, and hand work between them.",
  openGraph: {
    type: "website",
    title: "Penny — the companion for your AI coding agents",
    description: "See what your coding agents used, which lines they wrote, and keep them all on the same page.",
    images: ["/og.png"],
  },
  twitter: { card: "summary_large_image", images: ["/og.png"] },
  icons: {
    icon: "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Ccircle cx='16' cy='16' r='15' fill='%23b4692e'/%3E%3Ccircle cx='16' cy='16' r='11.5' fill='none' stroke='%23f3c79c' stroke-width='1.5'/%3E%3Ctext x='16' y='21.5' text-anchor='middle' font-family='Georgia,serif' font-size='15' font-weight='700' fill='%23fff3e6'%3Ep%3C/text%3E%3C/svg%3E",
  },
};

export const viewport: Viewport = { themeColor: "#0c0f0d", colorScheme: "light" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${sans.variable} ${mono.variable}`}>
      <body>
        <ClickSpark sparkColor={["#5fd49a", "#b4692e"]} sparkCount={8} sparkRadius={18}>
          <SiteHeader />
          <main>{children}</main>
          <SiteFooter />
        </ClickSpark>
      </body>
    </html>
  );
}
