import Link from "next/link";

export const GITHUB = "https://github.com/sarthwa8/penny";

export function Coin() {
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true">
      <circle cx="16" cy="16" r="15" fill="#b4692e" />
      <circle cx="16" cy="16" r="11.5" fill="none" stroke="#f3c79c" strokeWidth="1.5" />
      <text x="16" y="21.5" textAnchor="middle" fontFamily="Georgia, serif" fontSize="15" fontWeight="700" fill="#fff3e6">
        p
      </text>
    </svg>
  );
}

export function SiteHeader() {
  return (
    <header className="site-header">
      <div className="page">
        <Link href="/" className="wordmark" aria-label="Penny home">
          <Coin />
          Penny
        </Link>
        <nav className="nav" aria-label="Main">
          <Link href="/docs">Docs</Link>
          <Link href="/explorer">
            <span className="long">Spend </span>Explorer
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
        <p>Penny is free and open source (MIT). It isn&apos;t affiliated with Anthropic or OpenAI.</p>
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
