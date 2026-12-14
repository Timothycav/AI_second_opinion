import Link from "next/link";

import { requireSession } from "@/lib/server/auth/session";
import { listCoursesForFaculty } from "@/lib/courses/server";

import { CreateCourseForm } from "./create-course-form";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export default async function FacultyCoursesPage() {
  const session = await requireSession("faculty");
  const rows = await listCoursesForFaculty(session.uid);

  return (
    <main className="mx-auto flex min-h-[calc(100vh-40px)] max-w-4xl flex-col gap-6 p-8">
      <header className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Courses</h1>
          <p className="text-sm text-slate-600">
            Create a course, share the join code with students, then assign case sets.
          </p>
        </div>
        <Link
          href="/faculty"
          className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-100"
        >
          ← Faculty home
        </Link>
      </header>

      <section className="rounded-md border border-slate-200 bg-white p-4">
        <h2 className="text-base font-semibold text-slate-900">New course</h2>
        <CreateCourseForm />
      </section>

      <section>
        <h2 className="text-base font-semibold text-slate-900">Your courses</h2>
        {rows.length === 0 ? (
          <p className="mt-2 rounded-md border border-dashed border-slate-300 bg-white p-4 text-sm text-slate-600">
            No courses yet.
          </p>
        ) : (
          <ul className="mt-2 flex flex-col gap-3">
            {rows.map((c) => (
              <li
                key={c.id}
                className="rounded-md border border-slate-200 bg-white p-4 shadow-sm"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <Link
                      href={`/faculty/courses/${c.id}`}
                      className="text-base font-medium text-slate-900 underline"
                    >
                      {c.name}
                    </Link>
                    {c.term ? (
                      <span className="ml-2 text-xs text-slate-500">({c.term})</span>
                    ) : null}
                    <p className="mt-1 text-xs text-slate-500">
                      {c.enrollmentCount} student{c.enrollmentCount === 1 ? "" : "s"}
                      {" · "}created {c.createdAt.toISOString().slice(0, 10)}
                    </p>
                  </div>
                  <div className="flex flex-col items-end gap-1 text-right">
                    <span className="text-[11px] uppercase tracking-wide text-slate-500">
                      Join code
                    </span>
                    <span className="rounded bg-slate-900 px-2 py-1 font-mono text-sm text-white">
                      {c.joinCode}
                    </span>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
