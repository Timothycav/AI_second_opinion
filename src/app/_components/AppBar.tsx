import Link from "next/link";

type NavItem = { href: string; label: string };

/**
 * Shared top bar used on signed-in surfaces.
 *
 * Shows the product mark, a short nav, and a sign-out form. Visually small
 * on purpose so the page content leads the eye — this is academic
 * software, not consumer SaaS.
 */
export function AppBar({
  role,
  active,
  nav,
}: {
  role: "student" | "faculty";
  active?: string;
  nav: NavItem[];
}) {
  const home = role === "student" ? "/student" : "/faculty";
  return (
    <header className="appbar">
      <div className="appbar-inner">
        <Link href={home} className="appbar-brand" aria-label="AI Second Opinion home">
          <span className="appbar-brand-mark" aria-hidden="true">
            AI
          </span>
          <span>
            AI Second Opinion
            <span className="ml-2 hidden rounded bg-ink-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-ink-600 sm:inline">
              {role}
            </span>
          </span>
        </Link>
        <nav className="appbar-nav" aria-label="Primary">
          {nav.map((item) => {
            const isActive = active === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={
                  isActive ? "appbar-link appbar-link-active" : "appbar-link"
                }
              >
                {item.label}
              </Link>
            );
          })}
        </nav>
        <form action="/api/auth/logout" method="post">
          <button type="submit" className="btn btn-secondary btn-sm">
            Sign out
          </button>
        </form>
      </div>
    </header>
  );
}
