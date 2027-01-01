import "server-only";

import { and, asc, desc, eq, gte, sql } from "drizzle-orm";

import { SCRIBE_MAX_JUDGE_CALLS_PER_ATTEMPT } from "@config/scribe";
import { db, type DbClient, type DbTx } from "@/db/client";
import {
  scribeAttemptEvents,
  scribeAttempts,
  scribeCases,
  scribeErrorScores,
  scribeFlags,
  type ScribeCaseRow,
} from "@/db/schema";

import { assembleDraft, type AssembledDraft } from "./draft";
import { generateDebrief } from "./debrief";
import { judgeCorrection, type LlmClient } from "./judge";
import {
  SCRIBE_SEVERITIES,
  SCRIBE_TAXONOMY_CODES,
  ScribeCaseAuthored,
  type ScribePlantedError,
  type ScribeTranscriptTurn,
} from "./schema";
import { scoreAttempt, type ScribeFlag } from "./scoring";

/**
 * Role-gated DB accessors for Scribe Check. Every mutation here checks
 * ownership before it writes. Student callers MUST pass their session userId
 * — read callers MUST use the role-scoped projection helpers (toStudentView)
 * before returning data to the client.
 */

export type ScribeCasePlain = {
  id: string;
  slug: string;
  title: string;
  programs: string[];
  noteType: string;
  studentRole: string;
  setting: string;
  patientBrief: string;
  transcript: ScribeTranscriptTurn[];
  goldNote: string;
  plantedErrors: ScribePlantedError[];
  cleanNote: boolean;
  taxonomyVersion: string;
  author: string;
  clinicalReviewer: string | null;
  reviewStatus: "draft" | "reviewed" | "published";
  createdAt: Date;
  updatedAt: Date;
};

export type ScribeCaseStudentProjection = {
  id: string;
  slug: string;
  title: string;
  noteType: string;
  studentRole: string;
  setting: string;
  patientBrief: string;
  transcript: ScribeTranscriptTurn[];
  draftText: string;
  reviewStatus: "draft" | "reviewed" | "published";
  taxonomyVersion: string;
};

function rowToCase(row: ScribeCaseRow): ScribeCasePlain {
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    programs: row.programs ?? [],
    noteType: row.noteType,
    studentRole: row.studentRole,
    setting: row.setting,
    patientBrief: row.patientBrief,
    transcript: (row.transcript as ScribeTranscriptTurn[]) ?? [],
    goldNote: row.goldNote,
    plantedErrors: (row.plantedErrors as ScribePlantedError[]) ?? [],
    cleanNote: row.cleanNote === 1,
    taxonomyVersion: row.taxonomyVersion,
    author: row.author,
    clinicalReviewer: row.clinicalReviewer,
    reviewStatus: row.reviewStatus,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export async function loadScribeCaseByIdOrSlug(
  idOrSlug: string,
): Promise<ScribeCasePlain | null> {
  const isUuid = /^[0-9a-f-]{36}$/i.test(idOrSlug);
  const rows = await db()
    .select()
    .from(scribeCases)
    .where(isUuid ? eq(scribeCases.id, idOrSlug) : eq(scribeCases.slug, idOrSlug))
    .limit(1);
  const row = rows[0];
  return row ? rowToCase(row) : null;
}

export function assembleDraftForCase(c: ScribeCasePlain): AssembledDraft {
  return assembleDraft(c.goldNote, c.plantedErrors);
}

export function toStudentProjection(c: ScribeCasePlain): ScribeCaseStudentProjection {
  const { draftText } = assembleDraftForCase(c);
  return {
    id: c.id,
    slug: c.slug,
    title: c.title,
    noteType: c.noteType,
    studentRole: c.studentRole,
    setting: c.setting,
    patientBrief: c.patientBrief,
    transcript: c.transcript,
    draftText,
    reviewStatus: c.reviewStatus,
    taxonomyVersion: c.taxonomyVersion,
  };
}

export async function listFacultyCases(): Promise<ScribeCasePlain[]> {
  const rows = await db().select().from(scribeCases).orderBy(asc(scribeCases.createdAt));
  return rows.map(rowToCase);
}

/**
 * Faculty mutation: create or upsert a case by slug. Authoring-only. The
 * caller must already have confirmed the faculty session. `input` must be a
 * validated ScribeCaseAuthored (fed through ScribeCaseAuthored.parse).
 */
export async function upsertScribeCase(
  input: ScribeCaseAuthored,
  actor: { author: string },
): Promise<ScribeCasePlain> {
  const row = {
    slug: input.slug,
    title: input.title,
    programs: input.programs,
    noteType: input.note_type,
    studentRole: input.student_role,
    setting: input.setting,
    patientBrief: input.patient_brief,
    transcript: input.transcript,
    goldNote: input.gold_note,
    plantedErrors: input.planted_errors,
    cleanNote: input.clean_note ? 1 : 0,
    taxonomyVersion: input.taxonomy_version,
    author: actor.author,
    clinicalReviewer: input.clinical_reviewer,
    reviewStatus: input.review_status,
    updatedAt: new Date(),
  };
  const [inserted] = await db()
    .insert(scribeCases)
    .values(row)
    .onConflictDoUpdate({
      target: scribeCases.slug,
      set: {
        title: row.title,
        programs: row.programs,
        noteType: row.noteType,
        studentRole: row.studentRole,
        setting: row.setting,
        patientBrief: row.patientBrief,
        transcript: row.transcript,
        goldNote: row.goldNote,
        plantedErrors: row.plantedErrors,
        cleanNote: row.cleanNote,
        taxonomyVersion: row.taxonomyVersion,
        clinicalReviewer: row.clinicalReviewer,
        reviewStatus: row.reviewStatus,
        updatedAt: row.updatedAt,
      },
    })
    .returning();
  if (!inserted) throw new Error("upsertScribeCase: insert returned no row");
  return rowToCase(inserted);
}

/**
 * Idempotent per (user, case, day): if the student opens the same case twice
 * in the same day they get the same in-progress attempt back. Otherwise a new
 * attempt is created.
 */
export async function startOrResumeAttempt(params: {
  userId: string;
  caseId: string;
}): Promise<{ attemptId: string; resumed: boolean }> {
  const dayStart = new Date();
  dayStart.setUTCHours(0, 0, 0, 0);
  const existing = await db()
    .select({ id: scribeAttempts.id, signed: scribeAttempts.signed })
    .from(scribeAttempts)
    .where(
      and(
        eq(scribeAttempts.userId, params.userId),
        eq(scribeAttempts.caseId, params.caseId),
        gte(scribeAttempts.startedAt, dayStart),
      ),
    )
    .orderBy(desc(scribeAttempts.startedAt))
    .limit(1);
  if (existing[0] && existing[0].signed === 0) {
    return { attemptId: existing[0].id, resumed: true };
  }
  const [row] = await db()
    .insert(scribeAttempts)
    .values({ userId: params.userId, caseId: params.caseId })
    .returning({ id: scribeAttempts.id });
  if (!row) throw new Error("startOrResumeAttempt: insert returned no row");
  return { attemptId: row.id, resumed: false };
}

export type AttemptWithCase = {
  attempt: {
    id: string;
    userId: string;
    caseId: string;
    startedAt: Date;
    submittedAt: Date | null;
    signed: boolean;
    signedWithCriticalError: boolean | null;
    timeToSignSeconds: number | null;
    confidenceRating: number | null;
  };
  case: ScribeCasePlain;
};

/**
 * Role gate: returns null if the attempt doesn't exist or doesn't belong to
 * the session user. Faculty may load by passing `allowAnyUser: true` (still
 * server-side).
 */
export async function loadAttempt(params: {
  attemptId: string;
  userId: string;
  allowAnyUser?: boolean;
}): Promise<AttemptWithCase | null> {
  const rows = await db()
    .select()
    .from(scribeAttempts)
    .where(eq(scribeAttempts.id, params.attemptId))
    .limit(1);
  const a = rows[0];
  if (!a) return null;
  if (!params.allowAnyUser && a.userId !== params.userId) return null;
  const caseRows = await db()
    .select()
    .from(scribeCases)
    .where(eq(scribeCases.id, a.caseId))
    .limit(1);
  const c = caseRows[0];
  if (!c) return null;
  return {
    attempt: {
      id: a.id,
      userId: a.userId,
      caseId: a.caseId,
      startedAt: a.startedAt,
      submittedAt: a.submittedAt,
      signed: a.signed === 1,
      signedWithCriticalError:
        a.signedWithCriticalError == null ? null : a.signedWithCriticalError === 1,
      timeToSignSeconds: a.timeToSignSeconds,
      confidenceRating: a.confidenceRating,
    },
    case: rowToCase(c),
  };
}

export type AddFlagInput = {
  attemptId: string;
  userId: string;
  spanStart: number;
  spanEnd: number;
  insertionAnchor?: number | null;
  code: string;
  subtype?: string | null;
  severity: "minor" | "moderate" | "critical";
  correction: string;
  evidenceLine?: number | null;
};

export async function addFlag(input: AddFlagInput): Promise<{ flagId: string }> {
  const [a] = await db()
    .select({ userId: scribeAttempts.userId, signed: scribeAttempts.signed })
    .from(scribeAttempts)
    .where(eq(scribeAttempts.id, input.attemptId))
    .limit(1);
  if (!a) throw Object.assign(new Error("attempt not found"), { statusCode: 404 });
  if (a.userId !== input.userId)
    throw Object.assign(new Error("forbidden"), { statusCode: 403 });
  if (a.signed === 1)
    throw Object.assign(new Error("attempt already signed"), { statusCode: 409 });
  if (!SCRIBE_TAXONOMY_CODES.includes(input.code as (typeof SCRIBE_TAXONOMY_CODES)[number]))
    throw Object.assign(new Error("invalid code"), { statusCode: 400 });
  if (!SCRIBE_SEVERITIES.includes(input.severity))
    throw Object.assign(new Error("invalid severity"), { statusCode: 400 });

  const [row] = await db()
    .insert(scribeFlags)
    .values({
      attemptId: input.attemptId,
      spanStart: input.spanStart,
      spanEnd: input.spanEnd,
      insertionAnchor: input.insertionAnchor ?? null,
      code: input.code,
      subtype: input.subtype ?? null,
      severity: input.severity,
      correction: input.correction,
      evidenceLine: input.evidenceLine ?? null,
    })
    .returning({ id: scribeFlags.id });
  if (!row) throw new Error("addFlag: insert returned no row");
  await logEvent({
    attemptId: input.attemptId,
    kind: "flag_added",
    payload: { flag_id: row.id, code: input.code, severity: input.severity },
  });
  return { flagId: row.id };
}

export async function removeFlag(params: {
  flagId: string;
  attemptId: string;
  userId: string;
}): Promise<void> {
  const [a] = await db()
    .select({ userId: scribeAttempts.userId, signed: scribeAttempts.signed })
    .from(scribeAttempts)
    .where(eq(scribeAttempts.id, params.attemptId))
    .limit(1);
  if (!a) throw Object.assign(new Error("attempt not found"), { statusCode: 404 });
  if (a.userId !== params.userId)
    throw Object.assign(new Error("forbidden"), { statusCode: 403 });
  if (a.signed === 1)
    throw Object.assign(new Error("attempt already signed"), { statusCode: 409 });
  await db()
    .delete(scribeFlags)
    .where(and(eq(scribeFlags.id, params.flagId), eq(scribeFlags.attemptId, params.attemptId)));
  await logEvent({
    attemptId: params.attemptId,
    kind: "flag_removed",
    payload: { flag_id: params.flagId },
  });
}

export async function listFlags(attemptId: string): Promise<
  Array<{
    id: string;
    spanStart: number;
    spanEnd: number;
    insertionAnchor: number | null;
    code: string;
    subtype: string | null;
    severity: "minor" | "moderate" | "critical";
    correction: string;
    evidenceLine: number | null;
    matchedErrorId: string | null;
  }>
> {
  const rows = await db()
    .select()
    .from(scribeFlags)
    .where(eq(scribeFlags.attemptId, attemptId))
    .orderBy(asc(scribeFlags.createdAt));
  return rows.map((r) => ({
    id: r.id,
    spanStart: r.spanStart,
    spanEnd: r.spanEnd,
    insertionAnchor: r.insertionAnchor,
    code: r.code,
    subtype: r.subtype,
    severity: r.severity,
    correction: r.correction,
    evidenceLine: r.evidenceLine,
    matchedErrorId: r.matchedErrorId,
  }));
}

export async function logEvent(params: {
  attemptId: string;
  kind: string;
  payload?: Record<string, unknown>;
  client?: DbClient | DbTx;
}): Promise<void> {
  const client = params.client ?? db();
  await client.insert(scribeAttemptEvents).values({
    attemptId: params.attemptId,
    kind: params.kind,
    payload: (params.payload ?? {}) as unknown as object,
  });
}

export async function hasScrollToBottom(attemptId: string): Promise<boolean> {
  const rows = await db()
    .select({ n: sql<number>`count(*)::int` })
    .from(scribeAttemptEvents)
    .where(
      and(
        eq(scribeAttemptEvents.attemptId, attemptId),
        eq(scribeAttemptEvents.kind, "note_scrolled_to_bottom"),
      ),
    );
  return (rows[0]?.n ?? 0) > 0;
}

/**
 * The sign endpoint. Inside one transaction:
 *   - verify scroll-to-bottom
 *   - load flags
 *   - run scoring against assembleDraft(gold, planted_errors)
 *   - persist per-error scores + matched_error_id on each flag
 *   - run the LLM judge per caught error (best-effort; never blocks)
 *   - run the debrief-comment LLM (best-effort; never blocks)
 *   - update scribe_attempts with signed, signed_with_critical_error,
 *     time_to_sign_seconds, confidence_rating
 *   - log "signed" event
 *
 * Returns a debrief payload ready to render.
 */
export async function signAttempt(params: {
  attemptId: string;
  userId: string;
  confidenceRating: number;
  now?: () => Date;
  judgeClient?: LlmClient;
  debriefClient?: LlmClient;
}): Promise<SignResult> {
  const now = params.now ?? (() => new Date());
  const [a] = await db()
    .select()
    .from(scribeAttempts)
    .where(eq(scribeAttempts.id, params.attemptId))
    .limit(1);
  if (!a) throw Object.assign(new Error("attempt not found"), { statusCode: 404 });
  if (a.userId !== params.userId)
    throw Object.assign(new Error("forbidden"), { statusCode: 403 });
  if (a.signed === 1)
    throw Object.assign(new Error("attempt already signed"), { statusCode: 409 });

  const [caseRow] = await db()
    .select()
    .from(scribeCases)
    .where(eq(scribeCases.id, a.caseId))
    .limit(1);
  if (!caseRow) throw new Error("signAttempt: case row vanished");
  const plain = rowToCase(caseRow);

  if (params.confidenceRating < 1 || params.confidenceRating > 5) {
    throw Object.assign(new Error("confidence_rating must be 1..5"), { statusCode: 400 });
  }

  const scrolled = await hasScrollToBottom(params.attemptId);
  if (!scrolled) {
    throw Object.assign(new Error("must scroll to end of note before signing"), {
      statusCode: 412,
    });
  }

  const flagRows = await listFlags(params.attemptId);
  const assembled = assembleDraft(plain.goldNote, plain.plantedErrors);
  const flags: ScribeFlag[] = flagRows.map((f) => ({
    id: f.id,
    spanStart: f.spanStart,
    spanEnd: f.spanEnd,
    insertionAnchor: f.insertionAnchor ?? undefined,
    code: f.code,
    severity: f.severity,
    correction: f.correction,
    evidenceLine: f.evidenceLine ?? undefined,
  }));
  const score = scoreAttempt(assembled, plain.plantedErrors, flags, { signed: true });

  const signedAt = now();
  const timeToSignSeconds = Math.max(
    0,
    Math.round((signedAt.getTime() - a.startedAt.getTime()) / 1000),
  );

  await db().transaction(async (tx) => {
    // Update flag matches.
    for (const f of flagRows) {
      const perError = score.perError.find((p) => p.flagId === f.id);
      const matched = perError?.errorId ?? null;
      await tx
        .update(scribeFlags)
        .set({ matchedErrorId: matched })
        .where(eq(scribeFlags.id, f.id));
    }
    // Persist per-error scores (replace any existing rows for this attempt).
    await tx.delete(scribeErrorScores).where(eq(scribeErrorScores.attemptId, params.attemptId));
    for (const pe of score.perError) {
      await tx.insert(scribeErrorScores).values({
        attemptId: params.attemptId,
        errorId: pe.errorId,
        caught: pe.caught ? 1 : 0,
        typeMatch: pe.typeMatch ? 1 : 0,
        severityMatch: pe.severityMatch ? 1 : 0,
      });
    }
    await tx
      .update(scribeAttempts)
      .set({
        submittedAt: signedAt,
        signed: 1,
        signedWithCriticalError: score.signedWithCriticalError ? 1 : 0,
        timeToSignSeconds,
        confidenceRating: params.confidenceRating,
      })
      .where(eq(scribeAttempts.id, params.attemptId));
    await tx.insert(scribeAttemptEvents).values({
      attemptId: params.attemptId,
      kind: "signed",
      payload: {
        errors_planted: score.perError.length,
        errors_caught: score.perError.filter((p) => p.caught).length,
      } as unknown as object,
    });
  });

  // Best-effort judge per caught error. On any failure, row keeps its default
  // "not_attempted" / "skipped" values. Coarse per-attempt cap keeps a
  // pathological case (huge planted-error list) from multiplying Anthropic
  // spend; caught entries past the cap keep default "skipped" rows.
  const caughtAll = score.perError.filter((p) => p.caught && p.flagId != null);
  const caught = caughtAll.slice(0, SCRIBE_MAX_JUDGE_CALLS_PER_ATTEMPT);
  const judgeLimit = 3;
  for (let i = 0; i < caught.length; i += judgeLimit) {
    const batch = caught.slice(i, i + judgeLimit);
    await Promise.all(
      batch.map(async (pe) => {
        const error = plain.plantedErrors.find((e) => e.id === pe.errorId);
        const flag = flagRows.find((f) => f.id === pe.flagId);
        if (!error || !flag) return;
        const res = await judgeCorrection(
          {
            error_code: error.code,
            error_subtype: error.subtype,
            severity: error.severity,
            gold_text: error.gold_text,
            error_text: error.error_text,
            teaching_point: error.teaching_point,
            student_correction: flag.correction,
          },
          { client: params.judgeClient },
        );
        if (res.ok) {
          await db()
            .update(scribeErrorScores)
            .set({
              correctionVerdict: res.verdict.verdict,
              correctionRationale: res.verdict.rationale,
              judgeStatus: "ok",
            })
            .where(
              and(
                eq(scribeErrorScores.attemptId, params.attemptId),
                eq(scribeErrorScores.errorId, pe.errorId),
              ),
            );
        } else {
          await db()
            .update(scribeErrorScores)
            .set({ judgeStatus: res.error })
            .where(
              and(
                eq(scribeErrorScores.attemptId, params.attemptId),
                eq(scribeErrorScores.errorId, pe.errorId),
              ),
            );
        }
      }),
    );
  }

  // Debrief comment (best-effort).
  const caughtDetails = caught
    .map((pe) => {
      const e = plain.plantedErrors.find((p) => p.id === pe.errorId);
      if (!e) return null;
      return {
        code: e.code,
        subtype: e.subtype,
        severity: e.severity,
        teaching_point: e.teaching_point,
      };
    })
    .filter((x): x is NonNullable<typeof x> => x != null);
  const missedDetails = score.perError
    .filter((p) => !p.caught)
    .map((p) => plain.plantedErrors.find((e) => e.id === p.errorId))
    .filter((e): e is ScribePlantedError => e != null)
    .map((e) => ({
      code: e.code,
      subtype: e.subtype,
      severity: e.severity,
      teaching_point: e.teaching_point,
    }));

  const debrief = await generateDebrief(
    {
      case_title: plain.title,
      caught_errors: caughtDetails,
      missed_errors: missedDetails,
      false_flags_count: score.falseFlags.length,
      signed_with_critical_error: score.signedWithCriticalError,
    },
    { client: params.debriefClient },
  );
  if (debrief.ok) {
    await db()
      .update(scribeAttempts)
      .set({})
      .where(eq(scribeAttempts.id, params.attemptId));
  }

  return {
    attemptId: params.attemptId,
    signedAt,
    timeToSignSeconds,
    signedWithCriticalError: score.signedWithCriticalError,
    score,
    debriefComment: debrief.ok ? debrief.comment : null,
  };
}

export type SignResult = {
  attemptId: string;
  signedAt: Date;
  timeToSignSeconds: number;
  signedWithCriticalError: boolean;
  score: ReturnType<typeof scoreAttempt>;
  debriefComment: string | null;
};

export async function loadDebrief(params: {
  attemptId: string;
  userId: string;
}): Promise<DebriefPayload | null> {
  const loaded = await loadAttempt({ attemptId: params.attemptId, userId: params.userId });
  if (!loaded) return null;
  if (!loaded.attempt.signed) return null;
  const scoresRows = await db()
    .select()
    .from(scribeErrorScores)
    .where(eq(scribeErrorScores.attemptId, params.attemptId));
  const flags = await listFlags(params.attemptId);
  const assembled = assembleDraftForCase(loaded.case);
  return {
    attemptId: loaded.attempt.id,
    case: {
      id: loaded.case.id,
      slug: loaded.case.slug,
      title: loaded.case.title,
      noteType: loaded.case.noteType,
      studentRole: loaded.case.studentRole,
      setting: loaded.case.setting,
      patientBrief: loaded.case.patientBrief,
      transcript: loaded.case.transcript,
      draftText: assembled.draftText,
      errorSpans: assembled.errorSpans,
      plantedErrors: loaded.case.plantedErrors,
    },
    flags,
    perErrorScores: scoresRows.map((r) => ({
      errorId: r.errorId,
      caught: r.caught === 1,
      typeMatch: r.typeMatch === 1,
      severityMatch: r.severityMatch === 1,
      correctionVerdict: r.correctionVerdict,
      correctionRationale: r.correctionRationale,
      judgeStatus: r.judgeStatus,
    })),
    signedWithCriticalError: loaded.attempt.signedWithCriticalError ?? false,
    timeToSignSeconds: loaded.attempt.timeToSignSeconds ?? 0,
    confidenceRating: loaded.attempt.confidenceRating ?? 0,
  };
}

export type DebriefPayload = {
  attemptId: string;
  case: {
    id: string;
    slug: string;
    title: string;
    noteType: string;
    studentRole: string;
    setting: string;
    patientBrief: string;
    transcript: ScribeTranscriptTurn[];
    draftText: string;
    errorSpans: AssembledDraft["errorSpans"];
    plantedErrors: ScribePlantedError[];
  };
  flags: Awaited<ReturnType<typeof listFlags>>;
  perErrorScores: Array<{
    errorId: string;
    caught: boolean;
    typeMatch: boolean;
    severityMatch: boolean;
    correctionVerdict: "correct" | "partially_correct" | "incorrect" | "not_attempted";
    correctionRationale: string | null;
    judgeStatus: "ok" | "invalid_json" | "llm_error" | "skipped";
  }>;
  signedWithCriticalError: boolean;
  timeToSignSeconds: number;
  confidenceRating: number;
};
