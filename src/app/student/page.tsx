import Link from "next/link";
import { asc, eq } from "drizzle-orm";

import { db } from "@/db/client";
import { cases } from "@/db/schema";
import { listAssignmentsForStudent } from "@/lib/courses/server";
import { requireSession } from "@/lib/server/auth/session";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Student home.
 *
 * Primary view: case sets assigned to courses the student is enrolled in,
 * grouped by course and sorted by due date.
 *
 * Fallback view: if the student isn't enrolled anywhere yet, we show every
 * published case so a brand-new tenant without any course wiring can still
 * run the attempt flow end-to-end (used by AIS-6 smoke). The join prompt
 * stays visible above both views.
 */
export default async function StudentHomePage({
  searchParams,
}: {
  searchParams: Promise<{ joined?: string; status?: string }>;
}) {
  const session = await requireSession("student");
  const [assignments, publishedCases, sp] = await Promise.all([
    listAssignmentsForStudent(session.uid),
    db()
      .select({
        slug: cases.slug,
        title: cases.title,
        difficulty: cases.difficulty,
        programs: cases.programs,
      })
      .from(cases)
      .where(eq(cases.reviewStatus, "published"))
      .orderBy(asc(cases.slug)),
    searchParams,
  ]);

  const grouped = new Map<string, { courseName: string; items: typeof assignments }>();
  for (const a of assignments) {
    const existing = grouped.get(a.courseId);
    if (existing) existing.items.push(a);
    else grouped.set(a.courseId, { courseName: a.courseName, items: [a] });
  }

  return (
    <main className="mx-auto flex min-h-[calc(100vh-40px)] max-w-2xl flex-col gap-4 p-4 sm:p-8">
      <header className="flex items-center justify-between">
        <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">Your cases</h1>
        <form action="/api/auth/logout" method="post">
          <button
            type="submit"
            className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-100"
          >
            Sign out
          </button>
        </form>
      </header>

      {sp.joined ? (
        <div className="rounded-md border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">
          {sp.status === "existing"
            ? "You're already enrolled in this course."
            : "You're enrolled. Your assignments appear below."}
        </div>
      ) : null}

      <section className="rounded-md border border-slate-200 bg-white p-4 text-sm text-slate-600">
        Have a join code from your instructor?{" "}
        <JoinCourseForm />
      </section>

      {grouped.size === 0 ? (
        <p className="rounded-md border border-dashed border-slate-300 bg-white p-4 text-sm text-slate-600">
          You haven&apos;t joined a course yet. Enter your join code above to see assignments.
        </p>
      ) : (
        [...grouped.values()].map((group) => (
          <section key={group.courseName} className="flex flex-col gap-2">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">
              {group.courseName}
            </h2>
            <ul className="flex flex-col gap-2">
              {group.items.map((a) => (
                <li
                  key={a.assignmentId}
                  className="rounded-md border border-slate-200 bg-white p-4 shadow-sm"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <Link
                        href={`/student/assignments/${a.assignmentId}`}
                        className="text-base font-medium text-slate-900 underline"
                      >
                        {a.caseSetName}
                      </Link>
                      <p className="mt-1 text-xs text-slate-500">
                        {a.caseCount} case{a.caseCount === 1 ? "" : "s"} · due{" "}
                        {a.dueAt.toISOString().slice(0, 10)}
                      </p>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        ))
      )}

      {grouped.size === 0 && publishedCases.length > 0 ? (
        <section className="flex flex-col gap-2">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">
            All published cases
          </h2>
          <p className="text-xs text-slate-500">
            Shown because you aren&apos;t enrolled yet. Once you join a course, this list is
            replaced by your assigned sets.
          </p>
          <ul className="flex flex-col gap-2">
            {publishedCases.map((c) => (
              <li
                key={c.slug}
                className="rounded-md border border-slate-200 bg-white p-4 shadow-sm"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="text-base font-medium text-slate-900">{c.title}</h3>
                    <p className="mt-1 text-xs uppercase tracking-wide text-slate-500">
                      {c.difficulty} · {c.programs.join(", ")}
                    </p>
                  </div>
                  <form action="/student/attempts/start" method="post">
                    <input type="hidden" name="case_id" value={c.slug} />
                    <button
                      type="submit"
                      className="rounded-md bg-slate-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-800"
                    >
                      Start
                    </button>
                  </form>
                </div>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </main>
  );
}

function JoinCourseForm() {
  return (
    <form action="/student/join" method="get" className="mt-2 inline-flex items-center gap-2">
      <input
        name="code"
        placeholder="JOIN CODE"
        required
        className="w-32 rounded-md border border-slate-300 px-2 py-1 text-sm font-mono uppercase"
      />
      <button
        type="submit"
        className="rounded-md bg-slate-900 px-3 py-1 text-sm font-medium text-white hover:bg-slate-800"
      >
        Join
      </button>
    </form>
  );
}
