import Link from "next/link";

/**
 * Footer for public (unauthenticated) surfaces: /login, /join, /privacy, /terms.
 *
 * Carries the faculty-facing policy links and the fictional-cases line so the
 * banner message is reinforced at the bottom of long pages too.
 */
export function PublicFooter() {
  return (
    <footer className="mt-10 border-t border-ink-200 bg-white">
      <div className="mx-auto flex max-w-5xl flex-col items-start gap-3 px-4 py-5 text-xs text-ink-500 sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <p className="max-w-md">
          Fictional cases for education only. Not for clinical use.
        </p>
        <nav aria-label="Legal" className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <Link href="/privacy" className="hover:text-ink-800">
            Privacy
          </Link>
          <Link href="/terms" className="hover:text-ink-800">
            Terms
          </Link>
          <a
            href="mailto:support@aisecondopinion.com"
            className="hover:text-ink-800"
          >
            support@aisecondopinion.com
          </a>
        </nav>
      </div>
    </footer>
  );
}
