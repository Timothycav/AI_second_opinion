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
    <main className="mx-auto flex min-h-[calc(100vh-40px)] max-w-4xl flex-col gap-6 p-8">
      <header className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{course.name}</h1>
          <p className="text-sm text-slate-600">
            {course.term ?? "No term set"} · created{" "}
            {course.createdAt.toISOString().slice(0, 10)}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link
            href={`/faculty/courses/${course.id}/dashboard`}
            className="rounded-md border border-slate-900 bg-slate-900 px-3 py-1.5 text-sm text-white hover:bg-slate-800"
          >
            Dashboard
          </Link>
          <Link
            href="/faculty/courses"
            className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-100"
          >
            ← All courses
          </Link>
        </div>
      </header>

      <section className="rounded-md border border-slate-200 bg-white p-4">
        <h2 className="text-base font-semibold text-slate-900">Invite students</h2>
        <p className="mt-1 text-sm text-slate-600">
          Share either the join code or the direct link. Students must sign in first.
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <div>
            <div className="text-[11px] uppercase tracking-wide text-slate-500">
              Join code
            </div>
            <div className="mt-1 rounded bg-slate-900 px-3 py-1.5 font-mono text-base text-white">
              {course.joinCode}
            </div>
          </div>
          <div className="flex-1 min-w-[16rem]">
            <div className="text-[11px] uppercase tracking-wide text-slate-500">
              Join link
            </div>
            <div className="mt-1 break-all rounded border border-slate-200 bg-slate-50 px-3 py-1.5 font-mono text-xs text-slate-700">
              {joinUrl}
            </div>
          </div>
        </div>
      </section>

      <section className="rounded-md border border-slate-200 bg-white p-4">
        <h2 className="text-base font-semibold text-slate-900">Assigned case sets</h2>
        {assignments.length === 0 ? (
          <p className="mt-2 text-sm text-slate-600">No case sets assigned yet.</p>
        ) : (
          <ul className="mt-2 divide-y divide-slate-100">
            {assignments.map((a) => (
              <li key={a.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                <div>
                  <div className="font-medium text-slate-900">{a.caseSetName}</div>
                  <div className="text-xs text-slate-500">
                    {a.caseCount} case{a.caseCount === 1 ? "" : "s"} ·{" "}
                    {formatPercent(a.noneFractionBp)} NONE
                  </div>
                </div>
                <div className="text-right text-xs text-slate-600">
                  Due {a.dueAt.toISOString().slice(0, 10)}
                </div>
              </li>
            ))}
          </ul>
        )}
        <div className="mt-4 border-t border-slate-100 pt-4">
          <h3 className="text-sm font-semibold text-slate-900">Assign another set</h3>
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

      <section className="rounded-md border border-slate-200 bg-white p-4">
        <h2 className="text-base font-semibold text-slate-900">Roster</h2>
        {roster.length === 0 ? (
          <p className="mt-2 text-sm text-slate-600">
            No students yet. Share the invite above.
          </p>
        ) : (
          <ul className="mt-2 divide-y divide-slate-100">
            {roster.map((r) => (
              <li key={r.studentUserId} className="flex items-center justify-between py-2 text-sm">
                <span className="text-slate-900">{r.name ?? r.email}</span>
                <span className="text-xs text-slate-500">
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
