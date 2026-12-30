import Link from "next/link";

type NavLink = { href: string; label: string };

const LINKS: NavLink[] = [
  { href: "/for-faculty", label: "For faculty" },
  { href: "/for-students", label: "For students" },
  { href: "/learn", label: "Learn" },
  { href: "/taxonomy", label: "Taxonomy" },
  { href: "/about", label: "About" },
];

export function PublicNav({ active }: { active?: string }) {
  return (
    <header className="appbar">
      <div className="appbar-inner">
        <Link href="/" className="appbar-brand" aria-label="AI Second Opinion home">
          <span className="appbar-brand-mark" aria-hidden="true">
            AI
          </span>
          <span>AI Second Opinion</span>
        </Link>
        <nav className="appbar-nav" aria-label="Primary">
          {LINKS.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className={
                active === link.href
                  ? "appbar-link appbar-link-active"
                  : "appbar-link"
              }
            >
              {link.label}
            </Link>
          ))}
          <Link href="/login" className="btn btn-secondary btn-sm">
            Sign in
          </Link>
        </nav>
      </div>
    </header>
  );
}
