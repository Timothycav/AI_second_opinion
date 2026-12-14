import "server-only";

import { and, desc, eq, isNull } from "drizzle-orm";

import { db } from "@/db/client";
import { attemptEvents, attempts, cases } from "@/db/schema";
import type { AttemptRow } from "@/db/schema/attempts";
import type { CaseRow } from "@/db/schema/cases";
import { isAssignable } from "@/lib/cases/schema";

import {
  AttemptDecisionInput,
  wordCount,
  type AttemptDecisionInput as DecisionInput,
} from "./schema";

export type AttemptAccessError =
  | { kind: "not_found" }
  | { kind: "forbidden" }
  | { kind: "already_submitted" };

/**
 * Load an attempt the student owns, or return a typed failure. Never leaks
 * the existence of someone else's attempt: both `not found` and `wrong user`
 * surface as 404 at the route layer.
 */
export async function loadOwnedAttempt(
  attemptId: string,
  userId: string,
): Promise<
  | { ok: true; attempt: AttemptRow; case: CaseRow }
  | { ok: false; error: AttemptAccessError }
> {
  const rows = await db()
    .select()
    .from(attempts)
    .innerJoin(cases, eq(cases.id, attempts.caseId))
    .where(eq(attempts.id, attemptId))
    .limit(1);
  const row = rows[0];
  if (!row) return { ok: false, error: { kind: "not_found" } };
  if (row.attempts.userId !== userId) {
    // Treat as not_found so we don't reveal the attempt exists.
    return { ok: false, error: { kind: "not_found" } };
  }
  return { ok: true, attempt: row.attempts, case: row.cases };
}

/**
 * Start a new attempt, or return the student's existing in-flight attempt on
 * the same case so a refresh in the middle of the flow does not create a
 * duplicate. Only published, reviewer-signed cases are assignable.
 */
export async function startOrResumeAttempt(params: {
  userId: string;
  caseSlug: string;
}): Promise<
  | { ok: true; attempt: AttemptRow; case: CaseRow; resumed: boolean }
  | { ok: false; error: "case_not_found" | "case_not_assignable" }
> {
  const caseRows = await db()
    .select()
    .from(cases)
    .where(eq(cases.slug, params.caseSlug))
    .limit(1);
  const caseRow = caseRows[0];
  if (!caseRow) return { ok: false, error: "case_not_found" };
  if (
    !isAssignable({
      review_status: caseRow.reviewStatus,
      clinical_reviewer: caseRow.clinicalReviewer,
    })
  ) {
    return { ok: false, error: "case_not_assignable" };
  }

  const existing = await db()
    .select()
    .from(attempts)
    .where(
      and(
        eq(attempts.userId, params.userId),
        eq(attempts.caseId, caseRow.id),
        isNull(attempts.submittedAt),
      ),
    )
    .orderBy(desc(attempts.startedAt))
    .limit(1);
  if (existing[0]) {
    return { ok: true, attempt: existing[0], case: caseRow, resumed: true };
  }

  const [created] = await db()
    .insert(attempts)
    .values({ userId: params.userId, caseId: caseRow.id })
    .returning();
  if (!created) throw new Error("attempt insert returned no row");
  return { ok: true, attempt: created, case: caseRow, resumed: false };
}

export async function appendEvent(params: {
  attemptId: string;
  kind: string;
  payload?: Record<string, unknown>;
}): Promise<void> {
  await db().insert(attemptEvents).values({
    attemptId: params.attemptId,
    kind: params.kind,
    payload: params.payload ?? {},
  });
}

export async function listEvents(attemptId: string) {
  return db()
    .select()
    .from(attemptEvents)
    .where(eq(attemptEvents.attemptId, attemptId));
}

/**
 * Submit the student's decision. Idempotent-safe at the DB level because a
 * second call will see `submittedAt` already set and return already_submitted.
 */
export async function submitDecision(params: {
  attempt: AttemptRow;
  input: DecisionInput;
}): Promise<
  | { ok: true; attempt: AttemptRow }
  | { ok: false; error: "already_submitted" }
> {
  if (params.attempt.submittedAt) {
    return { ok: false, error: "already_submitted" };
  }

  const parsed = AttemptDecisionInput.parse(params.input);
  const now = new Date();
  const [updated] = await db()
    .update(attempts)
    .set({
      submittedAt: now,
      decision: parsed.decision,
      modificationText:
        parsed.decision === "modify" ? (parsed.modification_text?.trim() ?? null) : null,
      justification: parsed.justification,
      justificationWordCount: wordCount(parsed.justification),
    })
    .where(and(eq(attempts.id, params.attempt.id), isNull(attempts.submittedAt)))
    .returning();

  if (!updated) {
    // Lost the race — another request submitted first.
    return { ok: false, error: "already_submitted" };
  }

  await appendEvent({
    attemptId: updated.id,
    kind: "decision_submitted",
    payload: { decision: updated.decision },
  });

  return { ok: true, attempt: updated };
}
