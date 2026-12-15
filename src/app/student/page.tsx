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
    <main className="page page-md">
      <header className="page-header">
        <div>
          <h1 className="page-title">Your cases</h1>
          <p className="page-subtitle">
            Case sets assigned to your courses, grouped by course.
          </p>
        </div>
      </header>

      {sp.joined ? (
        <div className="alert-success">
          {sp.status === "existing"
            ? "You're already enrolled in this course."
            : "You're enrolled. Your assignments appear below."}
        </div>
      ) : null}

      <section className="card">
        <h2 className="section-title">Have a join code?</h2>
        <p className="hint mt-1">Enter the code from your instructor to enroll.</p>
        <JoinCourseForm />
      </section>

      {grouped.size === 0 ? (
        <div className="card-dashed">
          You haven&apos;t joined a course yet. Enter your join code above to see
          assignments.
        </div>
      ) : (
        [...grouped.values()].map((group) => (
          <section key={group.courseName} className="flex flex-col gap-3">
            <h2 className="eyebrow">{group.courseName}</h2>
            <ul className="flex flex-col gap-3">
              {group.items.map((a) => (
                <li key={a.assignmentId}>
                  <Link
                    href={`/student/assignments/${a.assignmentId}`}
                    className="card-interactive block"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <h3 className="text-base font-semibold text-ink-900">
                          {a.caseSetName}
                        </h3>
                        <p className="mt-1 text-xs text-ink-500">
                          {a.caseCount} case{a.caseCount === 1 ? "" : "s"} · due{" "}
                          {a.dueAt.toISOString().slice(0, 10)}
                        </p>
                      </div>
                      <span className="text-ink-400" aria-hidden="true">
                        →
                      </span>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))
      )}

      {grouped.size === 0 && publishedCases.length > 0 ? (
        <section className="flex flex-col gap-3">
          <h2 className="eyebrow">All published cases</h2>
          <p className="text-xs text-ink-500">
            Shown because you aren&apos;t enrolled yet. Once you join a course,
            this list is replaced by your assigned sets.
          </p>
          <ul className="flex flex-col gap-3">
            {publishedCases.map((c) => (
              <li key={c.slug} className="card">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="text-base font-semibold text-ink-900">{c.title}</h3>
                    <p className="mt-1 text-xs uppercase tracking-wide text-ink-500">
                      {c.difficulty} · {c.programs.join(", ")}
                    </p>
                  </div>
                  <form action="/student/attempts/start" method="post">
                    <input type="hidden" name="case_id" value={c.slug} />
                    <button type="submit" className="btn btn-primary btn-sm">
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
    <form
      action="/student/join"
      method="get"
      className="mt-3 flex flex-wrap items-center gap-2"
    >
      <input
        name="code"
        placeholder="JOIN CODE"
        required
        className="input w-40 font-mono uppercase tracking-wider"
      />
      <button type="submit" className="btn btn-primary btn-sm">
        Join
      </button>
    </form>
  );
}
