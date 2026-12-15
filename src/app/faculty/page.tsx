import Link from "next/link";

export const dynamic = "force-dynamic";

export default function FacultyHomePage() {
  return (
    <main className="page page-lg">
      <header className="page-header">
        <div>
          <h1 className="page-title">Faculty workspace</h1>
          <p className="page-subtitle">
            Author cases, assemble sets, and run them in your courses.
          </p>
        </div>
      </header>

      <nav className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Link href="/faculty/cases" className="card-interactive">
          <h2 className="text-base font-semibold text-ink-900">Cases</h2>
          <p className="mt-1 text-sm leading-6 text-ink-600">
            Author, preview, and publish cases. Required before adding to a set.
          </p>
        </Link>
        <Link href="/faculty/case-sets" className="card-interactive">
          <h2 className="text-base font-semibold text-ink-900">Case sets</h2>
          <p className="mt-1 text-sm leading-6 text-ink-600">
            Group published cases into sets. Mind the 25–30% NONE target.
          </p>
        </Link>
        <Link href="/faculty/courses" className="card-interactive">
          <h2 className="text-base font-semibold text-ink-900">Courses</h2>
          <p className="mt-1 text-sm leading-6 text-ink-600">
            Create a course, invite students by join code, and assign case sets.
          </p>
        </Link>
      </nav>
    </main>
  );
}
