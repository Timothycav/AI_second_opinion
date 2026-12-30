import Link from "next/link";

/**
 * Minimal public-marketing shell for /learn.
 *
 * Separate from the signed-in AppBar: the blog surface must render for
 * anonymous visitors and search crawlers.
 */
export default function LearnLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-white">
      <header className="appbar">
        <div className="appbar-inner">
          <Link href="/" className="appbar-brand" aria-label="AI Second Opinion — home">
            <span className="appbar-brand-mark" aria-hidden="true">
              AI
            </span>
            <span>
              AI Second Opinion
              <span className="ml-2 hidden rounded bg-ink-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-ink-600 sm:inline">
                Learn
              </span>
            </span>
          </Link>
          <nav className="appbar-nav" aria-label="Primary">
            <Link href="/learn" className="appbar-link">
              Articles
            </Link>
            <Link href="/login" className="appbar-link">
              Sign in
            </Link>
          </nav>
        </div>
      </header>
      {children}
      <footer className="border-t border-ink-200 bg-ink-50 py-8 text-center text-xs text-ink-600">
        <p>
          AI Second Opinion — training health-professions students to evaluate
          AI-generated clinical recommendations.
        </p>
        <p className="mt-1">
          Fictional cases for education only. Not for clinical use.
        </p>
        <p className="mt-2">
          <Link href="/taxonomy" className="hover:text-ink-800">
            Built on the Second Opinion Taxonomy v1.0
          </Link>
        </p>
      </footer>
    </div>
  );
}
