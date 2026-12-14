import Link from "next/link";

export const dynamic = "force-dynamic";

export default function FacultyHomePage() {
  return (
    <main className="mx-auto flex min-h-[calc(100vh-40px)] max-w-2xl flex-col gap-4 p-8">
      <header className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold tracking-tight">Faculty</h1>
        <form action="/api/auth/logout" method="post">
          <button
            type="submit"
            className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-100"
          >
            Sign out
          </button>
        </form>
      </header>

      <nav className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Link
          href="/faculty/cases"
          className="rounded-md border border-slate-200 bg-white p-4 shadow-sm hover:border-slate-400"
        >
          <h2 className="text-base font-semibold text-slate-900">Cases</h2>
          <p className="mt-1 text-sm text-slate-600">
            Author, preview, and publish cases. Required before adding to a set.
          </p>
        </Link>
        <Link
          href="/faculty/case-sets"
          className="rounded-md border border-slate-200 bg-white p-4 shadow-sm hover:border-slate-400"
        >
          <h2 className="text-base font-semibold text-slate-900">Case sets</h2>
          <p className="mt-1 text-sm text-slate-600">
            Group published cases into sets. Mind the 25–30% NONE target.
          </p>
        </Link>
        <Link
          href="/faculty/courses"
          className="rounded-md border border-slate-200 bg-white p-4 shadow-sm hover:border-slate-400"
        >
          <h2 className="text-base font-semibold text-slate-900">Courses</h2>
          <p className="mt-1 text-sm text-slate-600">
            Create a course, invite students by join code, and assign case sets.
          </p>
        </Link>
      </nav>
    </main>
  );
}
