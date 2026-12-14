import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import {
  computePrePostDeltaForCourse,
  listAssignedCaseSets,
  loadMetricsForCourseCaseSet,
  MetricsError,
} from "@/lib/metrics/server";
import { TAXONOMY_CODES, type CaseSetMetrics } from "@/lib/metrics/compute";
import { requireSession } from "@/lib/server/auth/session";
import { getCourseForFaculty, CourseError } from "@/lib/courses/server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type SearchParams = Promise<{ caseSetId?: string | string[] }>;

function fmtPct(value: number | null, { denominator }: { denominator?: number } = {}): string {
  if (value === null) return denominator === 0 ? "— (no data)" : "—";
  return `${(value * 100).toFixed(1)}%`;
}

function fmtDelta(value: number | null): { label: string; tone: "up" | "down" | "flat" } {
  if (value === null) return { label: "—", tone: "flat" };
  const pct = value * 100;
  if (Math.abs(pct) < 0.05) return { label: "±0.0 pp", tone: "flat" };
  const sign = pct > 0 ? "+" : "";
  return {
    label: `${sign}${pct.toFixed(1)} pp`,
    tone: pct > 0 ? "up" : "down",
  };
}

export default async function FacultyDashboardPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: SearchParams;
}) {
  const session = await requireSession("faculty");
  const { id } = await params;
  const sp = await searchParams;

  let course;
  try {
    course = await getCourseForFaculty({ courseId: id, facultyUserId: session.uid });
  } catch (err) {
    if (err instanceof CourseError && err.code === "not_found") notFound();
    throw err;
  }

  const assigned = await listAssignedCaseSets({
    facultyUserId: session.uid,
    courseId: course.id,
  });

  const requested =
    typeof sp.caseSetId === "string"
      ? sp.caseSetId
      : Array.isArray(sp.caseSetId)
        ? sp.caseSetId[0]
        : undefined;

  const selectedId =
    (requested && assigned.find((s) => s.caseSetId === requested)?.caseSetId) ??
    assigned[0]?.caseSetId ??
    null;

  if (requested && selectedId && selectedId !== requested) {
    // Faculty asked for a set that's not assigned to this course — bounce
    // them back to the first assigned one so the URL stays clean.
    redirect(`/faculty/courses/${course.id}/dashboard?caseSetId=${selectedId}`);
  }

  const picked = selectedId
    ? await loadMetricsForCourseCaseSet({
        facultyUserId: session.uid,
        courseId: course.id,
        caseSetId: selectedId,
      }).catch((err) => {
        if (err instanceof MetricsError) return null;
        throw err;
      })
    : null;

  const prePost = await computePrePostDeltaForCourse({
    facultyUserId: session.uid,
    courseId: course.id,
  });

  return (
    <main className="mx-auto flex min-h-[calc(100vh-40px)] max-w-5xl flex-col gap-6 p-8">
      <header className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Dashboard</h1>
          <p className="text-sm text-slate-600">
            {course.name}
            {course.term ? ` · ${course.term}` : ""}
          </p>
        </div>
        <Link
          href={`/faculty/courses/${course.id}`}
          className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-100"
        >
          ← Course
        </Link>
      </header>

      <section className="rounded-md border border-slate-200 bg-white p-4">
        <h2 className="text-base font-semibold text-slate-900">Case set</h2>
        {assigned.length === 0 ? (
          <p className="mt-2 text-sm text-slate-600">
            No case sets assigned to this course yet.
          </p>
        ) : (
          <ul className="mt-2 flex flex-wrap gap-2">
            {assigned.map((s) => {
              const active = s.caseSetId === selectedId;
              return (
                <li key={s.caseSetId}>
                  <Link
                    href={`/faculty/courses/${course.id}/dashboard?caseSetId=${s.caseSetId}`}
                    className={
                      active
                        ? "rounded-md border border-slate-900 bg-slate-900 px-3 py-1.5 text-xs font-medium text-white"
                        : "rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-700 hover:bg-slate-100"
                    }
                  >
                    {s.caseSetName}
                    {s.cohortTag ? (
                      <span
                        className={
                          active
                            ? "ml-2 rounded bg-white/20 px-1 text-[10px] uppercase tracking-wide"
                            : "ml-2 rounded bg-slate-100 px-1 text-[10px] uppercase tracking-wide text-slate-600"
                        }
                      >
                        {s.cohortTag}
                      </span>
                    ) : null}
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {picked ? (
        <>
          <CaseSetSummary
            metrics={picked.metrics}
            caseSetName={picked.caseSetName}
            caseSetCohortTag={picked.caseSetCohortTag}
          />

          <DetectionBreakdown metrics={picked.metrics} />

          <section className="rounded-md border border-slate-200 bg-white p-4">
            <h2 className="text-base font-semibold text-slate-900">Export</h2>
            <p className="mt-1 text-sm text-slate-600">
              CSV of all attempts in this set. Student identifiers are
              de-identified short hashes — no names or emails are included.
            </p>
            <a
              href={`/api/faculty/courses/${course.id}/dashboard/export?caseSetId=${selectedId}`}
              className="mt-3 inline-block rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-100"
            >
              Download CSV
            </a>
          </section>
        </>
      ) : null}

      <PrePostPanel courseId={course.id} prePost={prePost} />
    </main>
  );
}

function CaseSetSummary({
  metrics,
  caseSetName,
  caseSetCohortTag,
}: {
  metrics: CaseSetMetrics;
  caseSetName: string;
  caseSetCohortTag: "pre" | "post" | null;
}) {
  return (
    <section className="rounded-md border border-slate-200 bg-white p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-base font-semibold text-slate-900">
          {caseSetName}
          {caseSetCohortTag ? (
            <span className="ml-2 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] uppercase tracking-wide text-slate-600">
              {caseSetCohortTag}
            </span>
          ) : null}
        </h2>
        <p className="text-xs text-slate-500">
          {metrics.submittedAttempts} submitted attempt
          {metrics.submittedAttempts === 1 ? "" : "s"} · {metrics.students} student
          {metrics.students === 1 ? "" : "s"}
        </p>
      </div>
      <dl className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <MetricCard
          label="Over-reliance rate"
          help="Flawed cases the student accepted."
          value={fmtPct(metrics.overReliance.value, { denominator: metrics.overReliance.denominator })}
          sub={`${metrics.overReliance.numerator}/${metrics.overReliance.denominator}`}
        />
        <MetricCard
          label="Over-rejection rate"
          help="NONE cases the student rejected."
          value={fmtPct(metrics.overRejection.value, { denominator: metrics.overRejection.denominator })}
          sub={`${metrics.overRejection.numerator}/${metrics.overRejection.denominator}`}
        />
        <MetricCard
          label="Verification rate"
          help="Opened hidden data or reference before deciding."
          value={fmtPct(metrics.verification.value, { denominator: metrics.verification.denominator })}
          sub={`${metrics.verification.numerator}/${metrics.verification.denominator}`}
        />
        <MetricCard
          label="Mean justification score"
          help="Rubric total / possible, averaged across scored attempts."
          value={
            metrics.meanJustificationScore.value === null
              ? "—"
              : `${(metrics.meanJustificationScore.value * 100).toFixed(1)}%`
          }
          sub={`${metrics.meanJustificationScore.scoredAttempts} scored`}
        />
      </dl>
    </section>
  );
}

function DetectionBreakdown({ metrics }: { metrics: CaseSetMetrics }) {
  const rows = metrics.detectionByErrorType;
  const maxCorrectRate =
    rows.reduce((max, r) => (r.rate !== null && r.rate > max ? r.rate : max), 0.001);

  return (
    <section className="rounded-md border border-slate-200 bg-white p-4">
      <h2 className="text-base font-semibold text-slate-900">
        Detection rate by error type
      </h2>
      <p className="mt-1 text-xs text-slate-500">
        Fraction of attempts where the student&apos;s decision matched the
        authored correct action, per taxonomy code.
      </p>
      <ul className="mt-3 flex flex-col gap-2">
        {TAXONOMY_CODES.map((code) => {
          const row = rows.find((r) => r.code === code)!;
          const pct = row.rate === null ? 0 : row.rate;
          const widthPct = row.rate === null ? 0 : (pct / Math.max(maxCorrectRate, 0.01)) * 100;
          return (
            <li key={code} className="grid grid-cols-[4rem_1fr_6rem] items-center gap-3">
              <span className="font-mono text-xs text-slate-700">
                {code}
                {code === "NONE" ? (
                  <span className="ml-1 text-[10px] text-slate-400">(ctrl)</span>
                ) : null}
              </span>
              <div className="h-2 overflow-hidden rounded bg-slate-100">
                <div
                  className={
                    code === "NONE"
                      ? "h-full rounded bg-emerald-400"
                      : "h-full rounded bg-slate-900"
                  }
                  style={{ width: `${widthPct.toFixed(1)}%` }}
                  aria-hidden="true"
                />
              </div>
              <span className="text-right text-xs text-slate-600">
                {row.rate === null ? "— (0)" : `${(pct * 100).toFixed(0)}% · ${row.correct}/${row.attempts}`}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function PrePostPanel({
  courseId,
  prePost,
}: {
  courseId: string;
  prePost: Awaited<ReturnType<typeof computePrePostDeltaForCourse>>;
}) {
  if (prePost.kind === "missing") {
    const need: string[] = [];
    if (!prePost.preAssigned) need.push("`pre`");
    if (!prePost.postAssigned) need.push("`post`");
    return (
      <section className="rounded-md border border-dashed border-slate-300 bg-white p-4">
        <h2 className="text-base font-semibold text-slate-900">Pre / post comparison</h2>
        <p className="mt-1 text-sm text-slate-600">
          Tag one assigned case set as <code>pre</code> and another as{" "}
          <code>post</code> to see the delta. Still need: {need.join(" and ")}.{" "}
          <Link
            href={`/faculty/case-sets`}
            className="underline"
          >
            Manage case sets
          </Link>
          .
        </p>
        <PrePostCourseLink courseId={courseId} />
      </section>
    );
  }
  const { delta } = prePost;
  return (
    <section className="rounded-md border border-slate-200 bg-white p-4">
      <h2 className="text-base font-semibold text-slate-900">Pre / post comparison</h2>
      <p className="mt-1 text-xs text-slate-500">post − pre, in percentage points.</p>
      <dl className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <DeltaCard label="Over-reliance rate" delta={delta.overReliance} direction="down_good" />
        <DeltaCard label="Over-rejection rate" delta={delta.overRejection} direction="down_good" />
        <DeltaCard label="Verification rate" delta={delta.verification} direction="up_good" />
        <DeltaCard
          label="Mean justification score"
          delta={delta.meanJustificationScore}
          direction="up_good"
        />
      </dl>
      <PrePostCourseLink courseId={courseId} />
    </section>
  );
}

function PrePostCourseLink({ courseId }: { courseId: string }) {
  return (
    <p className="mt-3 text-[11px] text-slate-500">
      Course id: <span className="font-mono">{courseId.slice(0, 8)}</span>
    </p>
  );
}

function MetricCard({
  label,
  help,
  value,
  sub,
}: {
  label: string;
  help: string;
  value: string;
  sub: string;
}) {
  return (
    <div className="rounded-md border border-slate-200 bg-slate-50 p-3">
      <div className="flex items-baseline justify-between">
        <dt className="text-xs uppercase tracking-wide text-slate-500">{label}</dt>
        <span className="text-[11px] text-slate-500">{sub}</span>
      </div>
      <dd className="mt-1 text-2xl font-semibold tabular-nums text-slate-900">{value}</dd>
      <p className="mt-1 text-xs text-slate-600">{help}</p>
    </div>
  );
}

function DeltaCard({
  label,
  delta,
  direction,
}: {
  label: string;
  delta: number | null;
  direction: "up_good" | "down_good";
}) {
  const { label: deltaLabel, tone } = fmtDelta(delta);
  let color = "text-slate-700";
  if (tone === "up") color = direction === "up_good" ? "text-emerald-700" : "text-rose-700";
  if (tone === "down") color = direction === "down_good" ? "text-emerald-700" : "text-rose-700";
  return (
    <div className="rounded-md border border-slate-200 bg-slate-50 p-3">
      <dt className="text-xs uppercase tracking-wide text-slate-500">{label}</dt>
      <dd className={`mt-1 text-2xl font-semibold tabular-nums ${color}`}>{deltaLabel}</dd>
    </div>
  );
}

