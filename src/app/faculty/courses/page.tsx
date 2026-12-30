import Link from "next/link";

import { requireSession } from "@/lib/server/auth/session";
import { listCoursesForFaculty } from "@/lib/courses/server";

import { CreateCourseForm } from "./create-course-form";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export default async function FacultyCoursesPage() {
  const session = await requireSession("faculty");
  const rows = await listCoursesForFaculty(session.uid);
  const showResearchFields = !!session.isResearcher;

  return (
    <main className="page page-lg">
      <header className="page-header">
        <div>
          <h1 className="page-title">Courses</h1>
          <p className="page-subtitle">
            Create a course, share the join code with students, then assign case
            sets.
          </p>
        </div>
      </header>

      <section className="card">
        <h2 className="section-title">New course</h2>
        <CreateCourseForm showResearchFields={showResearchFields} />
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="section-title">Your courses</h2>
        {rows.length === 0 ? (
          <p className="card-dashed">No courses yet.</p>
        ) : (
          <ul className="flex flex-col gap-3">
            {rows.map((c) => (
              <li key={c.id} className="card">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <Link
                      href={`/faculty/courses/${c.id}`}
                      className="text-base font-semibold text-ink-900 hover:text-brand-700"
                    >
                      {c.name}
                    </Link>
                    {c.term ? (
                      <span className="ml-2 text-xs text-ink-500">({c.term})</span>
                    ) : null}
                    <p className="mt-1 text-xs text-ink-500">
                      {c.enrollmentCount} student
                      {c.enrollmentCount === 1 ? "" : "s"}
                      {" · "}created {c.createdAt.toISOString().slice(0, 10)}
                    </p>
                  </div>
                  <div className="flex flex-col items-end gap-1 text-right">
                    <span className="eyebrow">Join code</span>
                    <span className="rounded-md bg-ink-900 px-2.5 py-1 font-mono text-sm tracking-wider text-white">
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
