import "server-only";

import { and, eq, inArray, sql } from "drizzle-orm";

import { db } from "@/db/client";
import {
  assignments,
  attemptEvents,
  attempts,
  caseSetCases,
  caseSets,
  cases,
  courses,
  enrollments,
} from "@/db/schema";

import {
  computeCaseSetMetrics,
  prePostDelta,
  type CaseSetMetrics,
  type MetricAttempt,
  type MetricCase,
  type TaxonomyCode,
} from "./compute";

export class MetricsError extends Error {
  constructor(
    message: string,
    public readonly code: "course_not_found" | "not_owner" | "case_set_not_found",
  ) {
    super(message);
    this.name = "MetricsError";
  }
}

/**
 * Pull a scoped slice of attempts + cases for one (course, case_set) pair.
 *
 * Scoping rules:
 *   - caller must own the course (facultyUserId check)
 *   - attempts are restricted to users currently enrolled in the course,
 *     against cases that are members of the case_set
 *
 * We do not restrict to attempts that happened *after* the assignment was
 * created — faculty regularly re-assign a set, and we want historical
 * attempts to count toward the dashboard.
 */
export async function loadMetricsForCourseCaseSet(params: {
  facultyUserId: string;
  courseId: string;
  caseSetId: string;
}): Promise<{
  metrics: CaseSetMetrics;
  caseSetName: string;
  caseSetCohortTag: "pre" | "post" | null;
  courseName: string;
}> {
  const { facultyUserId, courseId, caseSetId } = params;
  const database = db();

  const [course] = await database
    .select({
      id: courses.id,
      name: courses.name,
      facultyUserId: courses.facultyUserId,
    })
    .from(courses)
    .where(eq(courses.id, courseId))
    .limit(1);
  if (!course) throw new MetricsError("course not found", "course_not_found");
  if (course.facultyUserId !== facultyUserId)
    throw new MetricsError("not owner", "not_owner");

  const [set] = await database
    .select({
      id: caseSets.id,
      name: caseSets.name,
      cohortTag: caseSets.cohortTag,
    })
    .from(caseSets)
    .where(eq(caseSets.id, caseSetId))
    .limit(1);
  if (!set) throw new MetricsError("case set not found", "case_set_not_found");

  // The cases in the set, with their error_type.
  const casesInSet = await database
    .select({
      caseId: cases.id,
      errorType: cases.errorType,
    })
    .from(caseSetCases)
    .innerJoin(cases, eq(cases.id, caseSetCases.caseId))
    .where(eq(caseSetCases.caseSetId, caseSetId));

  const metricCases: MetricCase[] = casesInSet.map((c) => ({
    caseId: c.caseId,
    errorType: c.errorType as TaxonomyCode,
  }));

  if (metricCases.length === 0) {
    return {
      metrics: computeCaseSetMetrics([], []),
      caseSetName: set.name,
      caseSetCohortTag: set.cohortTag,
      courseName: course.name,
    };
  }

  // Attempts for enrolled students against those cases. Verification uses
  // a correlated subquery on attempt_events so we don't need a second round
  // trip.
  const caseIds = metricCases.map((c) => c.caseId);

  const rows = await database
    .select({
      attemptId: attempts.id,
      studentId: attempts.userId,
      caseId: attempts.caseId,
      decision: attempts.decision,
      decisionCorrect: attempts.decisionCorrect,
      justificationFeedback: attempts.justificationFeedback,
      submittedAt: attempts.submittedAt,
      verifiedBeforeDecision: sql<boolean>`EXISTS (
        SELECT 1 FROM ${attemptEvents} AS ev
        WHERE ev.attempt_id = ${attempts.id}
          AND ev.kind IN ('reveal_hidden', 'open_reference')
          AND (${attempts.submittedAt} IS NULL OR ev.occurred_at <= ${attempts.submittedAt})
      )`,
    })
    .from(attempts)
    .innerJoin(enrollments, eq(enrollments.studentUserId, attempts.userId))
    .where(
      and(
        eq(enrollments.courseId, courseId),
        inArray(attempts.caseId, caseIds),
      ),
    );

  const metricAttempts: MetricAttempt[] = rows.map((r) => {
    const feedback = r.justificationFeedback as
      | { total_awarded?: number; total_possible?: number }
      | null;
    const score =
      feedback &&
      typeof feedback.total_awarded === "number" &&
      typeof feedback.total_possible === "number" &&
      feedback.total_possible > 0
        ? feedback.total_awarded / feedback.total_possible
        : null;
    return {
      attemptId: r.attemptId,
      studentId: r.studentId,
      caseId: r.caseId,
      decision: r.decision,
      decisionCorrect:
        r.decisionCorrect === 0 || r.decisionCorrect === 1 ? r.decisionCorrect : null,
      verifiedBeforeDecision: !!r.verifiedBeforeDecision,
      justificationScore: score,
    };
  });

  return {
    metrics: computeCaseSetMetrics(metricAttempts, metricCases),
    caseSetName: set.name,
    caseSetCohortTag: set.cohortTag,
    courseName: course.name,
  };
}

/**
 * The case sets assigned to a course, in order of `assignedAt DESC`.
 * Returned to the dashboard so faculty can pick which set to inspect.
 */
export async function listAssignedCaseSets(params: {
  facultyUserId: string;
  courseId: string;
}): Promise<
  Array<{
    caseSetId: string;
    caseSetName: string;
    cohortTag: "pre" | "post" | null;
    dueAt: Date;
  }>
> {
  const database = db();
  const [course] = await database
    .select({ id: courses.id, facultyUserId: courses.facultyUserId })
    .from(courses)
    .where(eq(courses.id, params.courseId))
    .limit(1);
  if (!course) throw new MetricsError("course not found", "course_not_found");
  if (course.facultyUserId !== params.facultyUserId)
    throw new MetricsError("not owner", "not_owner");

  const rows = await database
    .select({
      caseSetId: caseSets.id,
      caseSetName: caseSets.name,
      cohortTag: caseSets.cohortTag,
      dueAt: assignments.dueAt,
      assignedAt: assignments.assignedAt,
    })
    .from(assignments)
    .innerJoin(caseSets, eq(caseSets.id, assignments.caseSetId))
    .where(eq(assignments.courseId, params.courseId))
    .orderBy(sql`${assignments.assignedAt} DESC`);

  return rows.map((r) => ({
    caseSetId: r.caseSetId,
    caseSetName: r.caseSetName,
    cohortTag: r.cohortTag,
    dueAt: r.dueAt,
  }));
}

/**
 * Pre/post delta for a course — only returns a value when exactly one `pre`
 * and one `post` case set are assigned to the course.
 */
export async function computePrePostDeltaForCourse(params: {
  facultyUserId: string;
  courseId: string;
}): Promise<
  | { kind: "ready"; pre: CaseSetMetrics; post: CaseSetMetrics; delta: ReturnType<typeof prePostDelta> }
  | { kind: "missing"; preAssigned: boolean; postAssigned: boolean }
> {
  const sets = await listAssignedCaseSets(params);
  const pre = sets.find((s) => s.cohortTag === "pre");
  const post = sets.find((s) => s.cohortTag === "post");
  if (!pre || !post) {
    return { kind: "missing", preAssigned: !!pre, postAssigned: !!post };
  }
  const [preMetrics, postMetrics] = await Promise.all([
    loadMetricsForCourseCaseSet({
      facultyUserId: params.facultyUserId,
      courseId: params.courseId,
      caseSetId: pre.caseSetId,
    }),
    loadMetricsForCourseCaseSet({
      facultyUserId: params.facultyUserId,
      courseId: params.courseId,
      caseSetId: post.caseSetId,
    }),
  ]);
  return {
    kind: "ready",
    pre: preMetrics.metrics,
    post: postMetrics.metrics,
    delta: prePostDelta(preMetrics.metrics, postMetrics.metrics),
  };
}

/**
 * CSV export for one case set in one course. De-identifies students via a
 * stable per-student short id (first 8 hex chars of the DB userId) — no
 * names or emails are ever emitted. Faculty can map export ids back to
 * students in the roster if they need to.
 */
export async function buildAttemptCsv(params: {
  facultyUserId: string;
  courseId: string;
  caseSetId: string;
}): Promise<string> {
  const { facultyUserId, courseId, caseSetId } = params;
  const database = db();

  const [course] = await database
    .select({ id: courses.id, facultyUserId: courses.facultyUserId })
    .from(courses)
    .where(eq(courses.id, courseId))
    .limit(1);
  if (!course) throw new MetricsError("course not found", "course_not_found");
  if (course.facultyUserId !== facultyUserId)
    throw new MetricsError("not owner", "not_owner");

  const [set] = await database
    .select({ id: caseSets.id })
    .from(caseSets)
    .where(eq(caseSets.id, caseSetId))
    .limit(1);
  if (!set) throw new MetricsError("case set not found", "case_set_not_found");

  const caseRows = await database
    .select({
      caseId: cases.id,
      slug: cases.slug,
      errorType: cases.errorType,
      correctAction: cases.correctAction,
    })
    .from(caseSetCases)
    .innerJoin(cases, eq(cases.id, caseSetCases.caseId))
    .where(eq(caseSetCases.caseSetId, caseSetId));
  const caseById = new Map(caseRows.map((c) => [c.caseId, c]));
  const caseIds = caseRows.map((c) => c.caseId);

  if (caseIds.length === 0) return csvHeader() + "\n";

  const rows = await database
    .select({
      attemptId: attempts.id,
      studentId: attempts.userId,
      caseId: attempts.caseId,
      startedAt: attempts.startedAt,
      submittedAt: attempts.submittedAt,
      decision: attempts.decision,
      decisionCorrect: attempts.decisionCorrect,
      justificationWordCount: attempts.justificationWordCount,
      justificationFeedback: attempts.justificationFeedback,
      verifiedBeforeDecision: sql<boolean>`EXISTS (
        SELECT 1 FROM ${attemptEvents} AS ev
        WHERE ev.attempt_id = ${attempts.id}
          AND ev.kind IN ('reveal_hidden', 'open_reference')
          AND (${attempts.submittedAt} IS NULL OR ev.occurred_at <= ${attempts.submittedAt})
      )`,
    })
    .from(attempts)
    .innerJoin(enrollments, eq(enrollments.studentUserId, attempts.userId))
    .where(
      and(
        eq(enrollments.courseId, courseId),
        inArray(attempts.caseId, caseIds),
      ),
    )
    .orderBy(sql`${attempts.submittedAt} ASC NULLS LAST`);

  const lines = [csvHeader()];
  for (const r of rows) {
    const c = caseById.get(r.caseId);
    const feedback = r.justificationFeedback as
      | { total_awarded?: number; total_possible?: number }
      | null;
    const scoreFrac =
      feedback &&
      typeof feedback.total_awarded === "number" &&
      typeof feedback.total_possible === "number" &&
      feedback.total_possible > 0
        ? feedback.total_awarded / feedback.total_possible
        : null;
    lines.push(
      [
        csvCell(deidentify(r.studentId)),
        csvCell(deidentify(r.attemptId)),
        csvCell(c?.slug ?? ""),
        csvCell(c?.errorType ?? ""),
        csvCell(c?.correctAction ?? ""),
        csvCell(r.startedAt?.toISOString() ?? ""),
        csvCell(r.submittedAt?.toISOString() ?? ""),
        csvCell(r.decision ?? ""),
        csvCell(r.decisionCorrect === null ? "" : String(r.decisionCorrect)),
        csvCell(r.verifiedBeforeDecision ? "1" : "0"),
        csvCell(r.justificationWordCount === null ? "" : String(r.justificationWordCount)),
        csvCell(scoreFrac === null ? "" : scoreFrac.toFixed(4)),
      ].join(","),
    );
  }
  return lines.join("\n") + "\n";
}

export function csvHeader(): string {
  return [
    "student_id",
    "attempt_id",
    "case_slug",
    "error_type",
    "correct_action",
    "started_at",
    "submitted_at",
    "decision",
    "decision_correct",
    "verified_before_decision",
    "justification_word_count",
    "justification_score_fraction",
  ].join(",");
}

/**
 * Stable short id derived from the DB user/attempt id. The DB IDs are UUIDs
 * (not derivable from names/emails) so taking the first 8 hex chars is
 * already de-identified for research use — it just shortens the cell.
 */
export function deidentify(id: string): string {
  return id.replace(/-/g, "").slice(0, 12);
}

export function csvCell(value: string): string {
  if (/[",\n\r]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}
