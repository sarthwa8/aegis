import Link from "next/link";

export const GITHUB = "https://github.com/sarthwa8/aegis";

export function Shield() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 2 L20 5 V11 C20 16.2 16.6 20.3 12 22 C7.4 20.3 4 16.2 4 11 V5 Z" fill="#d3a752" />
      <path d="M8.5 12.2 L11 14.6 L15.6 9.6" stroke="#15110b" strokeWidth="1.9" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function SiteHeader() {
  return (
    <header className="site-header">
      <div className="page">
        <Link href="/" className="wordmark" aria-label="Aegis home">
          <Shield />
          Aegis
        </Link>
        <nav className="nav" aria-label="Main">
          <Link href="/docs">Docs</Link>
          <Link href="/explorer">
            <span className="long">Spend </span>Explorer
          </Link>
          <Link href="/docs#claude-code" className="hide-narrow">
            For Claude Code
          </Link>
          <a className="gh" href={GITHUB}>
            GitHub
          </a>
        </nav>
      </div>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="site-footer">
      <div className="page">
        <p>Aegis is open source (MIT) and built on the Claude Agent SDK. It isn&apos;t affiliated with Anthropic.</p>
        <nav aria-label="Footer">
          <Link href="/docs">Docs</Link>
          <Link href="/explorer">Spend Explorer</Link>
          <a href={`${GITHUB}/blob/main/CHANGELOG.md`}>Changelog</a>
          <a href={GITHUB}>GitHub</a>
        </nav>
      </div>
    </footer>
  );
}
