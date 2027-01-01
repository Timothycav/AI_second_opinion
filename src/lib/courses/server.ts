import "server-only";

import { and, asc, eq, inArray, sql } from "drizzle-orm";

import { db } from "@/db/client";
import {
  assignments,
  caseSetCases,
  caseSets,
  cases,
  courses,
  enrollments,
  researchConsents,
  scribeCases,
  users,
} from "@/db/schema";

import { computeCleanNoteFraction } from "./clean-note-fraction";
import { generateJoinCode } from "./join-code";
import { computeNoneFraction } from "./none-fraction";

const JOIN_CODE_MAX_ATTEMPTS = 10;

export class CourseError extends Error {
  constructor(
    message: string,
    public readonly code:
      | "not_found"
      | "not_owner"
      | "already_enrolled"
      | "invalid_cases"
      | "duplicate_assignment"
      | "code_collision",
  ) {
    super(message);
    this.name = "CourseError";
  }
}

/* ---------- courses ---------- */

export async function createCourse(params: {
  facultyUserId: string;
  name: string;
  term?: string | null;
  // AIS-85 study labels + research opt-in. All optional; existing callers
  // (faculty create flow) keep working without passing these.
  termLabel?: string | null;
  program?: string | null;
  level?: string | null;
  irbProtocolNumber?: string | null;
  researchEnabled?: boolean;
  consentText?: string | null;
}) {
  const database = db();
  let lastErr: unknown;
  for (let attempt = 0; attempt < JOIN_CODE_MAX_ATTEMPTS; attempt++) {
    const joinCode = generateJoinCode();
    try {
      const [row] = await database
        .insert(courses)
        .values({
          facultyUserId: params.facultyUserId,
          name: params.name.trim(),
          term: params.term?.trim() || null,
          joinCode,
          termLabel: params.termLabel?.trim() || null,
          program: params.program?.trim() || null,
          level: params.level?.trim() || null,
          irbProtocolNumber: params.irbProtocolNumber?.trim() || null,
          researchEnabled: !!params.researchEnabled,
          consentText: params.consentText?.trim() || null,
        })
        .returning();
      if (!row) throw new Error("insert returned no row");
      return row;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      if (message.includes("courses_join_code_idx") || message.includes("duplicate key")) {
        lastErr = err;
        continue;
      }
      throw err;
    }
  }
  throw new CourseError(
    `Failed to allocate a unique join code after ${JOIN_CODE_MAX_ATTEMPTS} attempts: ${
      lastErr instanceof Error ? lastErr.message : String(lastErr)
    }`,
    "code_collision",
  );
}

export async function listCoursesForFaculty(facultyUserId: string) {
  return db()
    .select({
      id: courses.id,
      name: courses.name,
      term: courses.term,
      joinCode: courses.joinCode,
      createdAt: courses.createdAt,
      archivedAt: courses.archivedAt,
      enrollmentCount: sql<number>`(
        SELECT COUNT(*)::int FROM ${enrollments}
        WHERE ${enrollments.courseId} = ${courses.id}
      )`,
    })
    .from(courses)
    .where(eq(courses.facultyUserId, facultyUserId))
    .orderBy(asc(courses.createdAt));
}

export async function getCourseForFaculty(params: {
  courseId: string;
  facultyUserId: string;
}) {
  const rows = await db()
    .select()
    .from(courses)
    .where(and(eq(courses.id, params.courseId), eq(courses.facultyUserId, params.facultyUserId)))
    .limit(1);
  if (rows.length === 0) throw new CourseError("course not found", "not_found");
  return rows[0]!;
}

export async function getCourseByJoinCode(joinCode: string) {
  const rows = await db()
    .select()
    .from(courses)
    .where(eq(courses.joinCode, joinCode))
    .limit(1);
  return rows[0] ?? null;
}

export async function listCourseRoster(courseId: string) {
  return db()
    .select({
      studentUserId: enrollments.studentUserId,
      email: users.email,
      name: users.name,
      enrolledAt: enrollments.enrolledAt,
    })
    .from(enrollments)
    .innerJoin(users, eq(users.id, enrollments.studentUserId))
    .where(eq(enrollments.courseId, courseId))
    .orderBy(asc(enrollments.enrolledAt));
}

/* ---------- enrollments ---------- */

/**
 * Enroll a student in a course. Idempotent — re-enrolling is a no-op and
 * returns the existing row. Returns `{ created }` so callers can tell the
 * difference for UI messaging.
 */
export async function enrollStudent(params: {
  courseId: string;
  studentUserId: string;
}): Promise<{
  created: boolean;
  enrollmentId: string;
  /**
   * AIS-85: true if the course has `research_enabled=true` and the student
   * has not yet decided consent. The join route uses this to redirect to the
   * one-time consent screen.
   */
  requiresConsent: boolean;
}> {
  const database = db();
  const existing = await database
    .select({ id: enrollments.id })
    .from(enrollments)
    .where(
      and(
        eq(enrollments.courseId, params.courseId),
        eq(enrollments.studentUserId, params.studentUserId),
      ),
    )
    .limit(1);

  let enrollmentId: string;
  let created: boolean;
  if (existing.length > 0) {
    enrollmentId = existing[0]!.id;
    created = false;
  } else {
    const [row] = await database
      .insert(enrollments)
      .values({ courseId: params.courseId, studentUserId: params.studentUserId })
      .returning({ id: enrollments.id });
    if (!row) throw new Error("enrollment insert returned no row");
    enrollmentId = row.id;
    created = true;
  }

  const requiresConsent = await courseRequiresConsent({
    courseId: params.courseId,
    studentUserId: params.studentUserId,
  });

  return { created, enrollmentId, requiresConsent };
}

async function courseRequiresConsent(params: {
  courseId: string;
  studentUserId: string;
}): Promise<boolean> {
  const database = db();
  const [course] = await database
    .select({ researchEnabled: courses.researchEnabled })
    .from(courses)
    .where(eq(courses.id, params.courseId))
    .limit(1);
  if (!course || !course.researchEnabled) return false;

  const existing = await database
    .select({ id: researchConsents.id })
    .from(researchConsents)
    .where(
      and(
        eq(researchConsents.userId, params.studentUserId),
        eq(researchConsents.courseId, params.courseId),
      ),
    )
    .limit(1);
  return existing.length === 0;
}

/* ---------- case sets ---------- */

/**
 * Create a case set from an ordered list of published case IDs. Rejects any
 * ID that isn't a published case so faculty cannot smuggle drafts into a
 * student-visible set. Stores the NONE fraction snapshot alongside.
 *
 * Board decision (AIS-92): one set = one case type. This entry point serves
 * AI Second Opinion cases only — it pulls from the `cases` table, and tags
 * the row as `case_type: 'ai_second_opinion'`. A future scribe-set creator
 * must be a separate entry point that pulls from `scribe_cases` and tags
 * `case_type: 'scribe_check'`. Do not add a mixed path here.
 */
export async function createCaseSet(params: {
  facultyUserId: string;
  name: string;
  caseIds: string[];
  studyLabel?: "pre_test" | "post_test" | "practice" | null;
}) {
  if (params.caseIds.length === 0) {
    throw new CourseError("case set must include at least one case", "invalid_cases");
  }
  const database = db();

  const rows = await database
    .select({
      id: cases.id,
      errorType: cases.errorType,
      reviewStatus: cases.reviewStatus,
    })
    .from(cases)
    .where(inArray(cases.id, params.caseIds));

  const byId = new Map(rows.map((r) => [r.id, r]));
  const missing = params.caseIds.filter((id) => !byId.has(id));
  if (missing.length > 0) {
    throw new CourseError(
      `unknown case ids: ${missing.join(", ")}`,
      "invalid_cases",
    );
  }
  const unpublished = rows.filter((r) => r.reviewStatus !== "published");
  if (unpublished.length > 0) {
    throw new CourseError(
      `cases must be published before adding to a set: ${unpublished
        .map((r) => r.id)
        .join(", ")}`,
      "invalid_cases",
    );
  }

  const orderedErrorTypes = params.caseIds.map((id) => byId.get(id)!.errorType);
  const summary = computeNoneFraction(orderedErrorTypes);

  const [set] = await database
    .insert(caseSets)
    .values({
      facultyUserId: params.facultyUserId,
      name: params.name.trim(),
      noneFractionBp: summary.fractionBp,
      studyLabel: params.studyLabel ?? null,
      caseType: "ai_second_opinion",
    })
    .returning();
  if (!set) throw new Error("case_sets insert returned no row");

  await database
    .insert(caseSetCases)
    .values(
      params.caseIds.map((caseId, index) => ({
        caseSetId: set.id,
        caseId,
        orderIndex: index,
      })),
    );

  return { set, summary };
}

/**
 * Create a Scribe Check case set. Companion to {@link createCaseSet}. The
 * two entry points are deliberately separate — a case set is single-type
 * (`ai_second_opinion` OR `scribe_check`) and the row tables differ.
 *
 * Validation:
 *  - At least one case id.
 *  - Every id resolves to a `scribe_cases` row.
 *  - Every case is `review_status = 'published'` — drafts are blocked.
 *
 * Side effect: stores the clean-note fraction (basis points) inside
 * `none_fraction_bp` so the existing caseSets column can reuse the slot for
 * scribe sets. The summary object returned is the caller's chance to render
 * the non-blocking "~20% clean note" warning in the publish flow.
 */
export async function createScribeCaseSet(params: {
  facultyUserId: string;
  name: string;
  caseIds: string[];
  studyLabel?: "pre_test" | "post_test" | "practice" | null;
}) {
  if (params.caseIds.length === 0) {
    throw new CourseError("case set must include at least one case", "invalid_cases");
  }
  const database = db();

  const rows = await database
    .select({
      id: scribeCases.id,
      cleanNote: scribeCases.cleanNote,
      reviewStatus: scribeCases.reviewStatus,
    })
    .from(scribeCases)
    .where(inArray(scribeCases.id, params.caseIds));

  const byId = new Map(rows.map((r) => [r.id, r]));
  const missing = params.caseIds.filter((id) => !byId.has(id));
  if (missing.length > 0) {
    throw new CourseError(
      `unknown scribe case ids: ${missing.join(", ")}`,
      "invalid_cases",
    );
  }
  const unpublished = rows.filter((r) => r.reviewStatus !== "published");
  if (unpublished.length > 0) {
    throw new CourseError(
      `scribe cases must be published before adding to a set: ${unpublished
        .map((r) => r.id)
        .join(", ")}`,
      "invalid_cases",
    );
  }

  const orderedCleanFlags = params.caseIds.map(
    (id) => byId.get(id)!.cleanNote === 1,
  );
  const summary = computeCleanNoteFraction(orderedCleanFlags);

  const [set] = await database
    .insert(caseSets)
    .values({
      facultyUserId: params.facultyUserId,
      name: params.name.trim(),
      noneFractionBp: summary.fractionBp,
      studyLabel: params.studyLabel ?? null,
      caseType: "scribe_check",
    })
    .returning();
  if (!set) throw new Error("case_sets insert returned no row");

  await database.insert(caseSetCases).values(
    params.caseIds.map((caseId, index) => ({
      caseSetId: set.id,
      caseId,
      orderIndex: index,
    })),
  );

  return { set, summary };
}

export async function listCaseSetsForFaculty(facultyUserId: string) {
  return db()
    .select({
      id: caseSets.id,
      name: caseSets.name,
      noneFractionBp: caseSets.noneFractionBp,
      createdAt: caseSets.createdAt,
      caseCount: sql<number>`(
        SELECT COUNT(*)::int FROM ${caseSetCases}
        WHERE ${caseSetCases.caseSetId} = ${caseSets.id}
      )`,
    })
    .from(caseSets)
    .where(eq(caseSets.facultyUserId, facultyUserId))
    .orderBy(asc(caseSets.createdAt));
}

export async function listCasesInSet(caseSetId: string) {
  return db()
    .select({
      caseId: caseSetCases.caseId,
      slug: cases.slug,
      title: cases.title,
      errorType: cases.errorType,
      difficulty: cases.difficulty,
      orderIndex: caseSetCases.orderIndex,
    })
    .from(caseSetCases)
    .innerJoin(cases, eq(cases.id, caseSetCases.caseId))
    .where(eq(caseSetCases.caseSetId, caseSetId))
    .orderBy(asc(caseSetCases.orderIndex));
}

/* ---------- assignments ---------- */

export async function assignCaseSet(params: {
  courseId: string;
  caseSetId: string;
  dueAt: Date;
  assignedByUserId: string;
}) {
  try {
    const [row] = await db()
      .insert(assignments)
      .values({
        courseId: params.courseId,
        caseSetId: params.caseSetId,
        dueAt: params.dueAt,
        assignedByUserId: params.assignedByUserId,
      })
      .returning();
    if (!row) throw new Error("assignments insert returned no row");
    return row;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (message.includes("assignments_course_set_idx") || message.includes("duplicate key")) {
      throw new CourseError(
        "this case set is already assigned to this course",
        "duplicate_assignment",
      );
    }
    throw err;
  }
}

export async function listAssignmentsForCourse(courseId: string) {
  return db()
    .select({
      id: assignments.id,
      caseSetId: assignments.caseSetId,
      dueAt: assignments.dueAt,
      assignedAt: assignments.assignedAt,
      caseSetName: caseSets.name,
      noneFractionBp: caseSets.noneFractionBp,
      caseCount: sql<number>`(
        SELECT COUNT(*)::int FROM ${caseSetCases}
        WHERE ${caseSetCases.caseSetId} = ${caseSets.id}
      )`,
    })
    .from(assignments)
    .innerJoin(caseSets, eq(caseSets.id, assignments.caseSetId))
    .where(eq(assignments.courseId, courseId))
    .orderBy(asc(assignments.dueAt));
}

/**
 * All assignments visible to a student, across every course they're enrolled
 * in. Used on the student home page to replace the global published-cases
 * list. The LLM/attempt path still keys off the published case rows directly.
 */
export async function listAssignmentsForStudent(studentUserId: string) {
  return db()
    .select({
      assignmentId: assignments.id,
      dueAt: assignments.dueAt,
      caseSetId: caseSets.id,
      caseSetName: caseSets.name,
      courseId: courses.id,
      courseName: courses.name,
      caseCount: sql<number>`(
        SELECT COUNT(*)::int FROM ${caseSetCases}
        WHERE ${caseSetCases.caseSetId} = ${caseSets.id}
      )`,
    })
    .from(assignments)
    .innerJoin(caseSets, eq(caseSets.id, assignments.caseSetId))
    .innerJoin(courses, eq(courses.id, assignments.courseId))
    .innerJoin(enrollments, eq(enrollments.courseId, courses.id))
    .where(eq(enrollments.studentUserId, studentUserId))
    .orderBy(asc(assignments.dueAt));
}

export async function listCasesForStudentAssignment(params: {
  studentUserId: string;
  assignmentId: string;
}) {
  const rows = await db()
    .select({
      caseId: cases.id,
      slug: cases.slug,
      title: cases.title,
      difficulty: cases.difficulty,
      programs: cases.programs,
      orderIndex: caseSetCases.orderIndex,
    })
    .from(assignments)
    .innerJoin(enrollments, eq(enrollments.courseId, assignments.courseId))
    .innerJoin(caseSetCases, eq(caseSetCases.caseSetId, assignments.caseSetId))
    .innerJoin(cases, eq(cases.id, caseSetCases.caseId))
    .where(
      and(
        eq(assignments.id, params.assignmentId),
        eq(enrollments.studentUserId, params.studentUserId),
      ),
    )
    .orderBy(asc(caseSetCases.orderIndex));
  return rows;
}
