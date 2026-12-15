import Link from "next/link";
import { notFound } from "next/navigation";

import {
  CourseError,
  getCourseForFaculty,
  listAssignmentsForCourse,
  listCaseSetsForFaculty,
  listCourseRoster,
} from "@/lib/courses/server";
import { requireSession } from "@/lib/server/auth/session";
import { headers } from "next/headers";

import { formatPercent } from "@/lib/courses/none-fraction";

import { AssignCaseSetForm } from "./assign-form";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export default async function FacultyCourseDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await requireSession("faculty");
  const { id } = await params;

  let course;
  try {
    course = await getCourseForFaculty({ courseId: id, facultyUserId: session.uid });
  } catch (err) {
    if (err instanceof CourseError && err.code === "not_found") notFound();
    throw err;
  }

  const [roster, assignments, sets, h] = await Promise.all([
    listCourseRoster(course.id),
    listAssignmentsForCourse(course.id),
    listCaseSetsForFaculty(session.uid),
    headers(),
  ]);

  const forwardedHost = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const forwardedProto = h.get("x-forwarded-proto") ?? "http";
  const joinUrl = `${forwardedProto}://${forwardedHost}/join/${course.joinCode}`;

  return (
    <main className="page page-lg">
      <header className="page-header">
        <div>
          <span className="eyebrow">Course</span>
          <h1 className="page-title">{course.name}</h1>
          <p className="page-subtitle">
            {course.term ?? "No term set"} · created{" "}
            {course.createdAt.toISOString().slice(0, 10)}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link
            href={`/faculty/courses/${course.id}/dashboard`}
            className="btn btn-primary btn-sm"
          >
            Open dashboard
          </Link>
          <Link href="/faculty/courses" className="btn btn-secondary btn-sm">
            ← All courses
          </Link>
        </div>
      </header>

      <section className="card">
        <h2 className="section-title">Invite students</h2>
        <p className="hint mt-1">
          Share either the join code or the direct link. Students must sign in
          first.
        </p>
        <div className="mt-4 flex flex-wrap items-stretch gap-3">
          <div>
            <div className="eyebrow">Join code</div>
            <div className="mt-1 rounded-md bg-ink-900 px-3 py-2 font-mono text-base tracking-wider text-white">
              {course.joinCode}
            </div>
          </div>
          <div className="min-w-[16rem] flex-1">
            <div className="eyebrow">Join link</div>
            <div className="mt-1 break-all rounded-md border border-ink-200 bg-ink-50 px-3 py-2 font-mono text-xs text-ink-700">
              {joinUrl}
            </div>
          </div>
        </div>
      </section>

      <section className="card">
        <h2 className="section-title">Assigned case sets</h2>
        {assignments.length === 0 ? (
          <p className="hint mt-2">No case sets assigned yet.</p>
        ) : (
          <ul className="mt-3 divide-y divide-ink-100">
            {assignments.map((a) => (
              <li
                key={a.id}
                className="flex items-center justify-between gap-3 py-3 text-sm"
              >
                <div>
                  <div className="font-medium text-ink-900">{a.caseSetName}</div>
                  <div className="mt-0.5 text-xs text-ink-500">
                    {a.caseCount} case{a.caseCount === 1 ? "" : "s"} ·{" "}
                    {formatPercent(a.noneFractionBp)} NONE
                  </div>
                </div>
                <div className="text-right text-xs text-ink-600">
                  Due {a.dueAt.toISOString().slice(0, 10)}
                </div>
              </li>
            ))}
          </ul>
        )}
        <div className="mt-5 border-t border-ink-100 pt-4">
          <h3 className="text-sm font-semibold text-ink-900">Assign another set</h3>
          <AssignCaseSetForm
            courseId={course.id}
            caseSets={sets.map((s) => ({
              id: s.id,
              name: s.name,
              caseCount: s.caseCount,
              noneFractionBp: s.noneFractionBp,
            }))}
          />
        </div>
      </section>

      <section className="card">
        <h2 className="section-title">Roster</h2>
        {roster.length === 0 ? (
          <p className="hint mt-2">No students yet. Share the invite above.</p>
        ) : (
          <ul className="mt-3 divide-y divide-ink-100">
            {roster.map((r) => (
              <li
                key={r.studentUserId}
                className="flex items-center justify-between py-2 text-sm"
              >
                <span className="text-ink-900">{r.name ?? r.email}</span>
                <span className="text-xs text-ink-500">
                  joined {r.enrolledAt.toISOString().slice(0, 10)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
