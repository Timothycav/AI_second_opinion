import "server-only";

import { and, desc, eq, inArray } from "drizzle-orm";

import { db } from "@/db/client";
import { courses, researchConsents } from "@/db/schema";

import { requireResearchIdSalt, researchId } from "./ids";

/**
 * Append-only consent reads (AIS-83 Phase 2).
 *
 * Every row is a point-in-time decision. The "current" consent for a user is
 * always the most recent row; historical rows stay for audit.
 */

export type ConsentStatus = {
  consented: boolean;
  decidedAt: Date;
  consentTextSnapshot: string;
  researchIdSnapshot: string;
};

/**
 * Latest consent row for (user, course), or null if the user has never
 * decided. Null means "needs consent screen before they can continue" when
 * the course has researchEnabled=true.
 */
export async function latestConsent(params: {
  userId: string;
  courseId: string;
}): Promise<ConsentStatus | null> {
  const [row] = await db()
    .select()
    .from(researchConsents)
    .where(
      and(
        eq(researchConsents.userId, params.userId),
        eq(researchConsents.courseId, params.courseId),
      ),
    )
    .orderBy(desc(researchConsents.createdAt))
    .limit(1);
  if (!row) return null;
  return {
    consented: row.consented,
    decidedAt: row.createdAt,
    consentTextSnapshot: row.consentTextSnapshot,
    researchIdSnapshot: row.researchIdSnapshot,
  };
}

/**
 * Append a new consent row. Snapshots the course's current consent text and
 * the user's current research_id, so the audit trail preserves exactly what
 * the user saw and agreed to.
 *
 * Idempotent-ish: calling with the same decision that is already current is
 * still appended (so you get a visit timestamp), but callers can skip the
 * append themselves by checking latestConsent() first.
 */
export async function recordConsent(params: {
  userId: string;
  courseId: string;
  consented: boolean;
}): Promise<ConsentStatus> {
  const database = db();

  const [course] = await database
    .select({ consentText: courses.consentText, researchEnabled: courses.researchEnabled })
    .from(courses)
    .where(eq(courses.id, params.courseId))
    .limit(1);
  if (!course) {
    throw new ResearchConsentError("course not found", "course_not_found");
  }
  if (!course.researchEnabled) {
    throw new ResearchConsentError(
      "course does not have research enabled",
      "not_research_enabled",
    );
  }

  const salt = requireResearchIdSalt();
  const rid = researchId(params.userId, salt);
  const consentTextSnapshot = course.consentText?.trim() || DEFAULT_CONSENT_TEXT;

  const [row] = await database
    .insert(researchConsents)
    .values({
      userId: params.userId,
      courseId: params.courseId,
      consented: params.consented,
      consentTextSnapshot,
      researchIdSnapshot: rid,
    })
    .returning();
  if (!row) throw new Error("research_consents insert returned no row");

  return {
    consented: row.consented,
    decidedAt: row.createdAt,
    consentTextSnapshot: row.consentTextSnapshot,
    researchIdSnapshot: row.researchIdSnapshot,
  };
}

/**
 * Bulk-fetch the latest consent for each (user, course) pair in a course.
 * Used by the export and dashboard "who has consented" views. Returns a
 * Map<userId, ConsentStatus>; users without any row are omitted (treat as
 * "not consented" at the call site).
 */
export async function latestConsentsForCourse(courseId: string): Promise<
  Map<string, ConsentStatus>
> {
  const rows = await db()
    .select()
    .from(researchConsents)
    .where(eq(researchConsents.courseId, courseId))
    .orderBy(desc(researchConsents.createdAt));

  const byUser = new Map<string, ConsentStatus>();
  for (const r of rows) {
    if (byUser.has(r.userId)) continue; // already captured the latest
    byUser.set(r.userId, {
      consented: r.consented,
      decidedAt: r.createdAt,
      consentTextSnapshot: r.consentTextSnapshot,
      researchIdSnapshot: r.researchIdSnapshot,
    });
  }
  return byUser;
}

/**
 * All research-enabled courses a student is actively enrolled in that still
 * need a consent decision. Used by the student layout to drive the banner /
 * blocking screen.
 */
export async function pendingConsentCourses(params: {
  userId: string;
  enrolledCourseIds: readonly string[];
}): Promise<Array<{ courseId: string; courseName: string; consentText: string }>> {
  if (params.enrolledCourseIds.length === 0) return [];
  const database = db();
  const enabled = await database
    .select({ id: courses.id, name: courses.name, consentText: courses.consentText })
    .from(courses)
    .where(
      and(
        inArray(courses.id, params.enrolledCourseIds as string[]),
        eq(courses.researchEnabled, true),
      ),
    );
  if (enabled.length === 0) return [];

  const latest = await database
    .select({
      courseId: researchConsents.courseId,
      createdAt: researchConsents.createdAt,
    })
    .from(researchConsents)
    .where(
      and(
        eq(researchConsents.userId, params.userId),
        inArray(
          researchConsents.courseId,
          enabled.map((c) => c.id),
        ),
      ),
    )
    .orderBy(desc(researchConsents.createdAt));
  const decided = new Set<string>();
  for (const r of latest) decided.add(r.courseId);

  return enabled
    .filter((c) => !decided.has(c.id))
    .map((c) => ({
      courseId: c.id,
      courseName: c.name,
      consentText: c.consentText?.trim() || DEFAULT_CONSENT_TEXT,
    }));
}

export const DEFAULT_CONSENT_TEXT =
  "Your instructor's course is part of a research study on AI literacy in " +
  "clinical education. Your de-identified attempt data (decisions, " +
  "justifications scrubbed of personal details, timing, and chat messages) " +
  "may be analyzed and reported in aggregate. No names, emails, or login " +
  "identifiers are ever exported. Your participation is voluntary; you can " +
  "decline below and continue using the course normally — your attempts " +
  "will be excluded from the study. You can revoke at any time from " +
  "Settings.";

export class ResearchConsentError extends Error {
  constructor(
    message: string,
    public readonly code: "course_not_found" | "not_research_enabled",
  ) {
    super(message);
    this.name = "ResearchConsentError";
  }
}
