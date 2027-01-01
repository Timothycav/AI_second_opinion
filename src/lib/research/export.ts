import "server-only";

import JSZip from "jszip";
import { and, asc, eq, inArray } from "drizzle-orm";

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
  scribeAttempts,
  scribeCases,
  scribeErrorScores,
  scribeFlags,
  scribeAttemptEvents,
  type ResearchConsentRow,
} from "@/db/schema";
import {
  computeCaseSetMetrics,
  type MetricAttempt,
  type MetricCase,
  type TaxonomyCode,
} from "@/lib/metrics/compute";

import {
  CODEBOOK_VERSION,
  renderCodebookMarkdown,
} from "./codebook";
import { latestConsentsForCourse } from "./consent";
import { requireResearchIdSalt, researchId } from "./ids";
import { redactPhi, redactedJsonCell } from "./redact";

export class ResearchExportError extends Error {
  constructor(
    message: string,
    public readonly code:
      | "course_not_found"
      | "not_owner"
      | "not_research_enabled"
      | "not_a_researcher",
  ) {
    super(message);
    this.name = "ResearchExportError";
  }
}

export type ResearchExportResult = {
  filename: string;
  zip: Buffer;
  consentedCount: number;
  excludedCount: number;
  attemptCount: number;
};

export type ResearchExportData = {
  course: Pick<
    CourseRow,
    | "id"
    | "name"
    | "termLabel"
    | "program"
    | "level"
    | "irbProtocolNumber"
    | "createdAt"
  >;
  roster: Array<{ studentUserId: string }>;
  consentByUser: Map<
    string,
    { consented: boolean; createdAt: Date }
  >;
  assignedSets: Array<{
    caseSetId: string;
    name: string;
    studyLabel: "pre_test" | "post_test" | "practice" | null;
    noneFractionBp: number;
    assignedAt: Date;
  }>;
  setMembers: Array<{ caseSetId: string; caseId: string; orderIndex: number }>;
  caseRows: Array<{
    caseId: string;
    slug: string;
    errorType: string;
    correctAction: string;
    difficulty: string;
    taxonomyVersion: string;
  }>;
  attemptRows: AttemptExportRow[];
  eventRows: Array<{
    attemptId: string;
    kind: string;
    payload: unknown;
    occurredAt: Date;
  }>;
  // --- Scribe Check additions (AIS-91 AC7) -------------------------------
  scribeCaseRows: Array<{
    caseId: string;
    slug: string;
    noteType: string;
    taxonomyVersion: string;
    cleanNote: boolean;
    plantedErrorCount: number;
    criticalPlantedCount: number;
  }>;
  scribeAttemptRows: ScribeAttemptExportRow[];
  scribeFlagRows: Array<{
    flagId: string;
    attemptId: string;
    code: string;
    subtype: string | null;
    severity: string;
    correction: string;
    evidenceLine: number | null;
    matchedErrorId: string | null;
  }>;
  scribeErrorScoreRows: Array<{
    attemptId: string;
    errorId: string;
    caught: number;
    typeMatch: number;
    severityMatch: number;
    correctionVerdict: string;
    judgeStatus: string;
  }>;
  scribeEventRows: Array<{
    attemptId: string;
    kind: string;
    payload: unknown;
    occurredAt: Date;
  }>;
};

export type ScribeAttemptExportRow = {
  attemptId: string;
  studentId: string;
  caseId: string;
  startedAt: Date;
  submittedAt: Date | null;
  signed: number;
  signedWithCriticalError: number | null;
  timeToSignSeconds: number | null;
  confidenceRating: number | null;
};

/**
 * Pure assembly from preloaded data. The DB-backed buildResearchExportZip
 * funnels through here, and the integration test calls this directly with
 * a simulated 15-student scenario.
 */
export async function buildResearchZipFromData(params: {
  data: ResearchExportData;
  salt: string;
  now: Date;
}): Promise<ResearchExportResult> {
  const { data, salt, now } = params;

  const consentedStudents = data.roster
    .filter((r) => data.consentByUser.get(r.studentUserId)?.consented === true)
    .map((r) => r.studentUserId);
  const excludedCount = data.roster.length - consentedStudents.length;

  const ridByUser = new Map<string, string>();
  for (const uid of consentedStudents) ridByUser.set(uid, researchId(uid, salt));

  const caseById = new Map(data.caseRows.map((c) => [c.caseId, c]));

  const firstSetForCase = new Map<string, string>();
  for (const s of data.assignedSets) {
    for (const m of data.setMembers) {
      if (m.caseSetId !== s.caseSetId) continue;
      if (!firstSetForCase.has(m.caseId)) firstSetForCase.set(m.caseId, s.caseSetId);
    }
  }

  const consentedAttempts = data.attemptRows.filter((a) => ridByUser.has(a.studentId));
  const attemptIds = new Set(consentedAttempts.map((a) => a.attemptId));
  const consentedEvents = data.eventRows.filter((e) => attemptIds.has(e.attemptId));

  const verifiedByAttempt = new Map<string, boolean>();
  for (const a of consentedAttempts) verifiedByAttempt.set(a.attemptId, false);
  for (const e of consentedEvents) {
    if (e.kind === "reveal_hidden" || e.kind === "open_reference") {
      const a = consentedAttempts.find((x) => x.attemptId === e.attemptId);
      if (!a) continue;
      if (a.submittedAt && e.occurredAt > a.submittedAt) continue;
      verifiedByAttempt.set(e.attemptId, true);
    }
  }

  const zip = new JSZip();
  zip.file(
    "users.csv",
    buildUsersCsv({ consentByUser: data.consentByUser, ridByUser, courseId: data.course.id }),
  );
  zip.file("courses.csv", buildCoursesCsv(data.course));
  zip.file("case_sets.csv", buildCaseSetsCsv(data.assignedSets));
  zip.file("cases.csv", buildCasesCsv(data.caseRows));
  zip.file(
    "attempts.csv",
    buildAttemptsCsv({
      attempts: consentedAttempts,
      ridByUser,
      caseById,
      firstSetForCase,
      courseId: data.course.id,
      verifiedByAttempt,
    }),
  );
  zip.file(
    "events.csv",
    buildEventsCsv({
      events: consentedEvents,
      ridByAttempt: new Map(
        consentedAttempts.map((a) => [a.attemptId, ridByUser.get(a.studentId)!] as const),
      ),
    }),
  );
  zip.file(
    "summary.csv",
    buildSummaryCsv({
      assignedSets: data.assignedSets,
      setMembers: data.setMembers,
      caseById,
      attemptRows: consentedAttempts,
      eventRows: consentedEvents,
    }),
  );
  // Scribe rows are filtered to consenting students just like the existing
  // AIS attempts. Emits empty (header-only) CSVs when the course has no
  // Scribe activity so the codebook columns remain stable.
  const consentedScribeAttempts = data.scribeAttemptRows.filter((a) =>
    ridByUser.has(a.studentId),
  );
  const consentedScribeAttemptIds = new Set(consentedScribeAttempts.map((a) => a.attemptId));
  const consentedScribeFlags = data.scribeFlagRows.filter((f) =>
    consentedScribeAttemptIds.has(f.attemptId),
  );
  const consentedScribeErrorScores = data.scribeErrorScoreRows.filter((r) =>
    consentedScribeAttemptIds.has(r.attemptId),
  );
  const consentedScribeEvents = data.scribeEventRows.filter((e) =>
    consentedScribeAttemptIds.has(e.attemptId),
  );
  const scribeCaseById = new Map(data.scribeCaseRows.map((c) => [c.caseId, c]));

  zip.file(
    "scribe_cases.csv",
    buildScribeCasesCsv(data.scribeCaseRows),
  );
  zip.file(
    "scribe_attempts.csv",
    buildScribeAttemptsCsv({
      attempts: consentedScribeAttempts,
      flags: consentedScribeFlags,
      errorScores: consentedScribeErrorScores,
      events: consentedScribeEvents,
      scribeCaseById,
      ridByUser,
      courseId: data.course.id,
    }),
  );
  zip.file(
    "scribe_flags.csv",
    buildScribeFlagsCsv({
      flags: consentedScribeFlags,
      ridByAttempt: new Map(
        consentedScribeAttempts.map(
          (a) => [a.attemptId, ridByUser.get(a.studentId)!] as const,
        ),
      ),
      scribeAttemptToCaseId: new Map(consentedScribeAttempts.map((a) => [a.attemptId, a.caseId])),
    }),
  );

  zip.file(
    "codebook.md",
    renderCodebookMarkdown({
      exportedAt: now,
      courseId: shortId(data.course.id),
      termLabel: data.course.termLabel ?? null,
      program: data.course.program ?? null,
      level: data.course.level ?? null,
      irbProtocolNumber: data.course.irbProtocolNumber ?? null,
    }),
  );
  zip.file(
    "README.txt",
    `AI Second Opinion — Research Export\n` +
      `Codebook version: ${CODEBOOK_VERSION}\n` +
      `Exported at: ${now.toISOString()}\n` +
      `Course: ${data.course.name}\n\n` +
      `See codebook.md for column-level documentation. All identifiers are\n` +
      `opaque; no names, emails, login ids, or IP addresses appear in any\n` +
      `file. Only consented students are included.\n`,
  );

  const content = await zip.generateAsync({
    type: "nodebuffer",
    compression: "DEFLATE",
  });
  const filename = `research-export-${slugify(data.course.name)}-${now
    .toISOString()
    .slice(0, 10)}.zip`;
  return {
    filename,
    zip: content,
    consentedCount: consentedStudents.length,
    excludedCount,
    attemptCount: consentedAttempts.length,
  };
}

/**
 * Build a ZIP of five CSVs + summary.csv + codebook.md for one course.
 *
 * Caller is responsible for authz (the route checks is_researcher + course
 * ownership before reaching here). This function re-validates ownership
 * defensively.
 */
export async function buildResearchExportZip(params: {
  facultyUserId: string;
  courseId: string;
  now?: Date;
}): Promise<ResearchExportResult> {
  const salt = requireResearchIdSalt();
  const database = db();
  const now = params.now ?? new Date();

  const [course] = await database
    .select()
    .from(courses)
    .where(eq(courses.id, params.courseId))
    .limit(1);
  if (!course) throw new ResearchExportError("course not found", "course_not_found");
  if (course.facultyUserId !== params.facultyUserId) {
    throw new ResearchExportError("not owner", "not_owner");
  }
  if (!course.researchEnabled) {
    throw new ResearchExportError(
      "course does not have research enabled",
      "not_research_enabled",
    );
  }

  /* -------- enrolled students + consent filter -------- */

  const roster = await database
    .select({
      studentUserId: enrollments.studentUserId,
    })
    .from(enrollments)
    .where(eq(enrollments.courseId, course.id));

  const consentByUser = await latestConsentsForCourse(course.id);
  const consentedStudents = roster
    .filter((r) => consentByUser.get(r.studentUserId)?.consented === true)
    .map((r) => r.studentUserId);

  /* -------- case sets + cases assigned to this course -------- */

  const assignedSets = await database
    .select({
      caseSetId: caseSets.id,
      name: caseSets.name,
      studyLabel: caseSets.studyLabel,
      noneFractionBp: caseSets.noneFractionBp,
      assignedAt: assignments.assignedAt,
    })
    .from(assignments)
    .innerJoin(caseSets, eq(caseSets.id, assignments.caseSetId))
    .where(eq(assignments.courseId, course.id))
    .orderBy(asc(assignments.assignedAt));

  const setIds = assignedSets.map((s) => s.caseSetId);
  const setMembers = setIds.length
    ? await database
        .select({
          caseSetId: caseSetCases.caseSetId,
          caseId: caseSetCases.caseId,
          orderIndex: caseSetCases.orderIndex,
        })
        .from(caseSetCases)
        .where(inArray(caseSetCases.caseSetId, setIds))
        .orderBy(asc(caseSetCases.orderIndex))
    : [];

  const caseIdsInExport = Array.from(new Set(setMembers.map((m) => m.caseId)));
  const caseRows = caseIdsInExport.length
    ? await database
        .select({
          caseId: cases.id,
          slug: cases.slug,
          errorType: cases.errorType,
          correctAction: cases.correctAction,
          difficulty: cases.difficulty,
          taxonomyVersion: cases.taxonomyVersion,
        })
        .from(cases)
        .where(inArray(cases.id, caseIdsInExport))
    : [];

  /* -------- attempts + events for consented students -------- */

  const attemptRows =
    consentedStudents.length && caseIdsInExport.length
      ? await database
          .select({
            attemptId: attempts.id,
            studentId: attempts.userId,
            caseId: attempts.caseId,
            startedAt: attempts.startedAt,
            submittedAt: attempts.submittedAt,
            decision: attempts.decision,
            decisionCorrect: attempts.decisionCorrect,
            justification: attempts.justification,
            modificationText: attempts.modificationText,
            justificationWordCount: attempts.justificationWordCount,
            justificationFeedback: attempts.justificationFeedback,
          })
          .from(attempts)
          .where(
            and(
              inArray(attempts.userId, consentedStudents),
              inArray(attempts.caseId, caseIdsInExport),
            ),
          )
      : [];

  const attemptIds = attemptRows.map((a) => a.attemptId);
  const eventRows = attemptIds.length
    ? await database
        .select({
          attemptId: attemptEvents.attemptId,
          kind: attemptEvents.kind,
          payload: attemptEvents.payload,
          occurredAt: attemptEvents.occurredAt,
        })
        .from(attemptEvents)
        .where(inArray(attemptEvents.attemptId, attemptIds))
        .orderBy(asc(attemptEvents.occurredAt))
    : [];

  /* -------- Scribe attempts for consenting students in this course ------- */

  const enrolledUserIds = roster.map((r) => r.studentUserId);
  const scribeAttemptRowsRaw =
    enrolledUserIds.length
      ? await database
          .select({
            attemptId: scribeAttempts.id,
            studentId: scribeAttempts.userId,
            caseId: scribeAttempts.caseId,
            startedAt: scribeAttempts.startedAt,
            submittedAt: scribeAttempts.submittedAt,
            signed: scribeAttempts.signed,
            signedWithCriticalError: scribeAttempts.signedWithCriticalError,
            timeToSignSeconds: scribeAttempts.timeToSignSeconds,
            confidenceRating: scribeAttempts.confidenceRating,
          })
          .from(scribeAttempts)
          .where(inArray(scribeAttempts.userId, enrolledUserIds))
      : [];
  const scribeAttemptIdsForThisCourse = scribeAttemptRowsRaw.map((a) => a.attemptId);
  const scribeCaseIdsForThisCourse = Array.from(
    new Set(scribeAttemptRowsRaw.map((a) => a.caseId)),
  );
  const scribeCaseRowsRaw = scribeCaseIdsForThisCourse.length
    ? await database
        .select({
          caseId: scribeCases.id,
          slug: scribeCases.slug,
          noteType: scribeCases.noteType,
          taxonomyVersion: scribeCases.taxonomyVersion,
          cleanNote: scribeCases.cleanNote,
          plantedErrors: scribeCases.plantedErrors,
        })
        .from(scribeCases)
        .where(inArray(scribeCases.id, scribeCaseIdsForThisCourse))
    : [];
  const scribeFlagRowsRaw = scribeAttemptIdsForThisCourse.length
    ? await database
        .select({
          flagId: scribeFlags.id,
          attemptId: scribeFlags.attemptId,
          code: scribeFlags.code,
          subtype: scribeFlags.subtype,
          severity: scribeFlags.severity,
          correction: scribeFlags.correction,
          evidenceLine: scribeFlags.evidenceLine,
          matchedErrorId: scribeFlags.matchedErrorId,
        })
        .from(scribeFlags)
        .where(inArray(scribeFlags.attemptId, scribeAttemptIdsForThisCourse))
    : [];
  const scribeErrorScoreRowsRaw = scribeAttemptIdsForThisCourse.length
    ? await database
        .select({
          attemptId: scribeErrorScores.attemptId,
          errorId: scribeErrorScores.errorId,
          caught: scribeErrorScores.caught,
          typeMatch: scribeErrorScores.typeMatch,
          severityMatch: scribeErrorScores.severityMatch,
          correctionVerdict: scribeErrorScores.correctionVerdict,
          judgeStatus: scribeErrorScores.judgeStatus,
        })
        .from(scribeErrorScores)
        .where(inArray(scribeErrorScores.attemptId, scribeAttemptIdsForThisCourse))
    : [];
  const scribeEventRowsRaw = scribeAttemptIdsForThisCourse.length
    ? await database
        .select({
          attemptId: scribeAttemptEvents.attemptId,
          kind: scribeAttemptEvents.kind,
          payload: scribeAttemptEvents.payload,
          occurredAt: scribeAttemptEvents.occurredAt,
        })
        .from(scribeAttemptEvents)
        .where(inArray(scribeAttemptEvents.attemptId, scribeAttemptIdsForThisCourse))
        .orderBy(asc(scribeAttemptEvents.occurredAt))
    : [];

  return buildResearchZipFromData({
    data: {
      course,
      roster,
      consentByUser: new Map(
        Array.from(consentByUser.entries()).map(
          ([uid, c]) => [uid, { consented: c.consented, createdAt: c.decidedAt }] as const,
        ),
      ),
      assignedSets,
      setMembers,
      caseRows,
      attemptRows,
      eventRows,
      scribeCaseRows: scribeCaseRowsRaw.map((c) => {
        const planted = (c.plantedErrors as Array<{ severity: string }>) ?? [];
        return {
          caseId: c.caseId,
          slug: c.slug,
          noteType: c.noteType,
          taxonomyVersion: c.taxonomyVersion,
          cleanNote: c.cleanNote === 1,
          plantedErrorCount: planted.length,
          criticalPlantedCount: planted.filter((e) => e.severity === "critical").length,
        };
      }),
      scribeAttemptRows: scribeAttemptRowsRaw,
      scribeFlagRows: scribeFlagRowsRaw,
      scribeErrorScoreRows: scribeErrorScoreRowsRaw,
      scribeEventRows: scribeEventRowsRaw,
    },
    salt,
    now,
  });
}

/* ====================================================================== *
 *                          CSV writers                                   *
 * ====================================================================== */

type CourseRow = typeof courses.$inferSelect;
type CourseExportShape = Pick<
  CourseRow,
  | "id"
  | "name"
  | "createdAt"
  | "termLabel"
  | "program"
  | "level"
  | "irbProtocolNumber"
>;

function buildUsersCsv(params: {
  consentByUser: Map<string, Pick<ResearchConsentRow, "consented" | "createdAt"> & object>;
  ridByUser: Map<string, string>;
  courseId: string;
}): string {
  const header = ["research_id", "course_id", "consented_at"];
  const lines = [header.join(",")];
  const sortedRids = Array.from(params.ridByUser.values()).sort();
  const ridToUid = new Map<string, string>();
  for (const [uid, rid] of params.ridByUser.entries()) ridToUid.set(rid, uid);
  for (const rid of sortedRids) {
    const uid = ridToUid.get(rid)!;
    const consent = params.consentByUser.get(uid);
    lines.push(
      [
        csvCell(rid),
        csvCell(shortId(params.courseId)),
        csvCell(consent?.createdAt.toISOString() ?? ""),
      ].join(","),
    );
  }
  return lines.join("\n") + "\n";
}

function buildCoursesCsv(course: CourseExportShape): string {
  const header = [
    "course_id",
    "term_label",
    "program",
    "level",
    "irb_protocol_number",
    "research_enabled_at",
  ];
  const lines = [header.join(",")];
  lines.push(
    [
      csvCell(shortId(course.id)),
      csvCell(course.termLabel ?? ""),
      csvCell(course.program ?? ""),
      csvCell(course.level ?? ""),
      csvCell(course.irbProtocolNumber ?? ""),
      csvCell(course.createdAt.toISOString()),
    ].join(","),
  );
  return lines.join("\n") + "\n";
}

function buildCaseSetsCsv(
  sets: Array<{
    caseSetId: string;
    name: string;
    studyLabel: "pre_test" | "post_test" | "practice" | null;
    noneFractionBp: number;
  }>,
): string {
  const header = ["case_set_id", "name", "study_label", "none_fraction_bp"];
  const lines = [header.join(",")];
  const seen = new Set<string>();
  for (const s of sets) {
    if (seen.has(s.caseSetId)) continue;
    seen.add(s.caseSetId);
    lines.push(
      [
        csvCell(shortId(s.caseSetId)),
        csvCell(s.name),
        csvCell(s.studyLabel ?? ""),
        csvCell(String(s.noneFractionBp)),
      ].join(","),
    );
  }
  return lines.join("\n") + "\n";
}

function buildCasesCsv(
  rows: Array<{
    caseId: string;
    slug: string;
    errorType: string;
    correctAction: string;
    difficulty: string;
    taxonomyVersion: string;
  }>,
): string {
  const header = [
    "case_id",
    "slug",
    "error_type",
    "correct_action",
    "difficulty",
    "taxonomy_version",
  ];
  const lines = [header.join(",")];
  for (const r of rows) {
    lines.push(
      [
        csvCell(shortId(r.caseId)),
        csvCell(r.slug),
        csvCell(r.errorType),
        csvCell(r.correctAction),
        csvCell(r.difficulty),
        csvCell(r.taxonomyVersion),
      ].join(","),
    );
  }
  return lines.join("\n") + "\n";
}

export type AttemptExportRow = {
  attemptId: string;
  studentId: string;
  caseId: string;
  startedAt: Date;
  submittedAt: Date | null;
  decision: "accept" | "modify" | "reject" | null;
  decisionCorrect: number | null;
  justification: string | null;
  modificationText: string | null;
  justificationWordCount: number | null;
  justificationFeedback: unknown;
};

function buildAttemptsCsv(params: {
  attempts: AttemptExportRow[];
  ridByUser: Map<string, string>;
  caseById: Map<
    string,
    { slug: string; errorType: string; correctAction: string; taxonomyVersion: string }
  >;
  firstSetForCase: Map<string, string>;
  courseId: string;
  verifiedByAttempt: Map<string, boolean>;
}): string {
  const header = [
    "research_id",
    "attempt_id",
    "course_id",
    "case_id",
    "case_set_id",
    "case_slug",
    "error_type",
    "correct_action",
    "taxonomy_version",
    "started_at",
    "submitted_at",
    "decision",
    "decision_correct",
    "verified_before_decision",
    "justification_word_count",
    "justification_score_fraction",
    "justification_text",
    "modification_text",
  ];
  const lines = [header.join(",")];
  for (const a of params.attempts) {
    const rid = params.ridByUser.get(a.studentId);
    if (!rid) continue; // non-consented — defensive, filtered already
    const c = params.caseById.get(a.caseId);
    const feedback = a.justificationFeedback as
      | { total_awarded?: number; total_possible?: number }
      | null;
    const scoreFrac =
      feedback &&
      typeof feedback.total_awarded === "number" &&
      typeof feedback.total_possible === "number" &&
      feedback.total_possible > 0
        ? feedback.total_awarded / feedback.total_possible
        : null;
    const setId = params.firstSetForCase.get(a.caseId);
    lines.push(
      [
        csvCell(rid),
        csvCell(shortId(a.attemptId)),
        csvCell(shortId(params.courseId)),
        csvCell(shortId(a.caseId)),
        csvCell(setId ? shortId(setId) : ""),
        csvCell(c?.slug ?? ""),
        csvCell(c?.errorType ?? ""),
        csvCell(c?.correctAction ?? ""),
        csvCell(c?.taxonomyVersion ?? ""),
        csvCell(a.startedAt.toISOString()),
        csvCell(a.submittedAt?.toISOString() ?? ""),
        csvCell(a.decision ?? ""),
        csvCell(a.decisionCorrect === null ? "" : String(a.decisionCorrect)),
        csvCell(params.verifiedByAttempt.get(a.attemptId) ? "1" : "0"),
        csvCell(a.justificationWordCount === null ? "" : String(a.justificationWordCount)),
        csvCell(scoreFrac === null ? "" : scoreFrac.toFixed(4)),
        csvCell(redactPhi(a.justification)),
        csvCell(redactPhi(a.modificationText)),
      ].join(","),
    );
  }
  return lines.join("\n") + "\n";
}

function buildEventsCsv(params: {
  events: Array<{
    attemptId: string;
    kind: string;
    payload: unknown;
    occurredAt: Date;
  }>;
  ridByAttempt: Map<string, string>;
}): string {
  const header = ["research_id", "attempt_id", "kind", "occurred_at", "payload_json"];
  const lines = [header.join(",")];
  for (const e of params.events) {
    const rid = params.ridByAttempt.get(e.attemptId);
    if (!rid) continue;
    lines.push(
      [
        csvCell(rid),
        csvCell(shortId(e.attemptId)),
        csvCell(e.kind),
        csvCell(e.occurredAt.toISOString()),
        csvCell(redactedJsonCell(e.payload)),
      ].join(","),
    );
  }
  return lines.join("\n") + "\n";
}

function buildSummaryCsv(params: {
  assignedSets: Array<{
    caseSetId: string;
    name: string;
    studyLabel: "pre_test" | "post_test" | "practice" | null;
    noneFractionBp: number;
  }>;
  setMembers: Array<{ caseSetId: string; caseId: string }>;
  caseById: Map<
    string,
    { slug: string; errorType: string; correctAction: string; taxonomyVersion: string }
  >;
  attemptRows: AttemptExportRow[];
  eventRows: Array<{ attemptId: string; kind: string; occurredAt: Date }>;
}): string {
  const header = [
    "case_set_id",
    "case_set_name",
    "study_label",
    "submitted_attempts",
    "students",
    "over_reliance_rate",
    "over_reliance_numer",
    "over_reliance_denom",
    "over_rejection_rate",
    "over_rejection_numer",
    "over_rejection_denom",
    "verification_rate",
    "verification_numer",
    "verification_denom",
    "mean_justification_score",
    "mean_justification_scored_attempts",
  ];
  const lines = [header.join(",")];

  // Index verification by attempt for a reusable boolean.
  const verifiedByAttempt = new Map<string, boolean>();
  for (const a of params.attemptRows) verifiedByAttempt.set(a.attemptId, false);
  for (const e of params.eventRows) {
    if (e.kind === "reveal_hidden" || e.kind === "open_reference") {
      const a = params.attemptRows.find((x) => x.attemptId === e.attemptId);
      if (!a) continue;
      if (a.submittedAt && e.occurredAt > a.submittedAt) continue;
      verifiedByAttempt.set(e.attemptId, true);
    }
  }

  // Deduplicate sets while preserving assign order.
  const seen = new Set<string>();
  for (const s of params.assignedSets) {
    if (seen.has(s.caseSetId)) continue;
    seen.add(s.caseSetId);
    const caseIds = params.setMembers
      .filter((m) => m.caseSetId === s.caseSetId)
      .map((m) => m.caseId);
    const metricCases: MetricCase[] = caseIds
      .map((cid) => {
        const c = params.caseById.get(cid);
        return c ? { caseId: cid, errorType: c.errorType as TaxonomyCode } : null;
      })
      .filter((x): x is MetricCase => x !== null);
    const caseIdSet = new Set(caseIds);
    const metricAttempts: MetricAttempt[] = params.attemptRows
      .filter((a) => caseIdSet.has(a.caseId))
      .map((a) => {
        const feedback = a.justificationFeedback as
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
          attemptId: a.attemptId,
          studentId: a.studentId,
          caseId: a.caseId,
          decision: a.decision,
          decisionCorrect:
            a.decisionCorrect === 0 || a.decisionCorrect === 1
              ? (a.decisionCorrect as 0 | 1)
              : null,
          verifiedBeforeDecision: !!verifiedByAttempt.get(a.attemptId),
          justificationScore: score,
        };
      });
    const m = computeCaseSetMetrics(metricAttempts, metricCases);
    lines.push(
      [
        csvCell(shortId(s.caseSetId)),
        csvCell(s.name),
        csvCell(s.studyLabel ?? ""),
        csvCell(String(m.submittedAttempts)),
        csvCell(String(m.students)),
        csvCell(formatRate(m.overReliance.value)),
        csvCell(String(m.overReliance.numerator)),
        csvCell(String(m.overReliance.denominator)),
        csvCell(formatRate(m.overRejection.value)),
        csvCell(String(m.overRejection.numerator)),
        csvCell(String(m.overRejection.denominator)),
        csvCell(formatRate(m.verification.value)),
        csvCell(String(m.verification.numerator)),
        csvCell(String(m.verification.denominator)),
        csvCell(formatRate(m.meanJustificationScore.value)),
        csvCell(String(m.meanJustificationScore.scoredAttempts)),
      ].join(","),
    );
  }
  return lines.join("\n") + "\n";
}

/* ====================================================================== *
 *                          Helpers                                       *
 * ====================================================================== */

/**
 * Shorten a UUID for cross-reference inside the export without leaking
 * the full DB id. 12 hex chars = ~48 bits, collision-free within a course.
 */
export function shortId(id: string): string {
  return id.replace(/-/g, "").slice(0, 12);
}

export function csvCell(value: string): string {
  if (/[",\n\r]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

export function formatRate(value: number | null): string {
  if (value === null) return "";
  return value.toFixed(4);
}

/* ====================================================================== *
 *                      Scribe Check CSV writers                          *
 * ====================================================================== */

function buildScribeCasesCsv(
  rows: Array<{
    caseId: string;
    slug: string;
    noteType: string;
    taxonomyVersion: string;
    cleanNote: boolean;
    plantedErrorCount: number;
    criticalPlantedCount: number;
  }>,
): string {
  const header = [
    "scribe_case_id",
    "slug",
    "note_type",
    "taxonomy_version",
    "clean_note",
    "planted_error_count",
    "critical_planted_count",
  ];
  const lines = [header.join(",")];
  for (const r of rows) {
    lines.push(
      [
        csvCell(shortId(r.caseId)),
        csvCell(r.slug),
        csvCell(r.noteType),
        csvCell(r.taxonomyVersion),
        csvCell(r.cleanNote ? "1" : "0"),
        csvCell(String(r.plantedErrorCount)),
        csvCell(String(r.criticalPlantedCount)),
      ].join(","),
    );
  }
  return lines.join("\n") + "\n";
}

function buildScribeAttemptsCsv(params: {
  attempts: ScribeAttemptExportRow[];
  flags: Array<{ attemptId: string; matchedErrorId: string | null; evidenceLine: number | null }>;
  errorScores: Array<{
    attemptId: string;
    caught: number;
    typeMatch: number;
    correctionVerdict: string;
  }>;
  events: Array<{ attemptId: string; kind: string }>;
  scribeCaseById: Map<
    string,
    {
      slug: string;
      noteType: string;
      taxonomyVersion: string;
      plantedErrorCount: number;
      criticalPlantedCount: number;
    }
  >;
  ridByUser: Map<string, string>;
  courseId: string;
}): string {
  const header = [
    "research_id",
    "scribe_attempt_id",
    "course_id",
    "scribe_case_id",
    "case_slug",
    "note_type",
    "taxonomy_version",
    "errors_planted",
    "errors_caught",
    "critical_planted",
    "critical_caught",
    "false_flags",
    "type_accuracy",
    "correction_correct",
    "correction_partial",
    "correction_incorrect",
    "signed",
    "signed_with_critical_error",
    "transcript_searches",
    "flags_with_evidence",
    "time_to_sign_seconds",
    "confidence_rating",
    "started_at",
    "submitted_at",
  ];
  const lines = [header.join(",")];

  // Index per-attempt tallies.
  const flagsByAttempt = new Map<string, Array<{ matchedErrorId: string | null; evidenceLine: number | null }>>();
  for (const f of params.flags) {
    const bucket = flagsByAttempt.get(f.attemptId) ?? [];
    bucket.push({ matchedErrorId: f.matchedErrorId, evidenceLine: f.evidenceLine });
    flagsByAttempt.set(f.attemptId, bucket);
  }
  const scoresByAttempt = new Map<
    string,
    Array<{ caught: number; typeMatch: number; correctionVerdict: string }>
  >();
  for (const s of params.errorScores) {
    const bucket = scoresByAttempt.get(s.attemptId) ?? [];
    bucket.push({ caught: s.caught, typeMatch: s.typeMatch, correctionVerdict: s.correctionVerdict });
    scoresByAttempt.set(s.attemptId, bucket);
  }
  const transcriptSearchesByAttempt = new Map<string, number>();
  for (const e of params.events) {
    if (e.kind === "transcript_search") {
      transcriptSearchesByAttempt.set(
        e.attemptId,
        (transcriptSearchesByAttempt.get(e.attemptId) ?? 0) + 1,
      );
    }
  }

  for (const a of params.attempts) {
    const rid = params.ridByUser.get(a.studentId);
    if (!rid) continue;
    const c = params.scribeCaseById.get(a.caseId);
    const scores = scoresByAttempt.get(a.attemptId) ?? [];
    const attemptFlags = flagsByAttempt.get(a.attemptId) ?? [];
    const errorsPlanted = scores.length || c?.plantedErrorCount || 0;
    const errorsCaught = scores.filter((s) => s.caught === 1).length;
    const criticalPlanted = c?.criticalPlantedCount ?? 0;
    // criticalCaught requires knowing which errors are critical, which the score
    // row doesn't carry. Derive from signedWithCriticalError: if signed and
    // flag=true, then 0..(criticalPlanted-1) were caught. Best-effort.
    const criticalCaught =
      a.signed === 1 && a.signedWithCriticalError === 1
        ? Math.max(0, criticalPlanted - 1)
        : criticalPlanted;
    const caughtCount = scores.filter((s) => s.caught === 1).length;
    const typeAcc =
      caughtCount === 0
        ? null
        : scores.filter((s) => s.typeMatch === 1 && s.caught === 1).length / caughtCount;
    const falseFlags = attemptFlags.filter((f) => f.matchedErrorId == null).length;
    const correctionCorrect = scores.filter((s) => s.correctionVerdict === "correct").length;
    const correctionPartial = scores.filter((s) => s.correctionVerdict === "partially_correct").length;
    const correctionIncorrect = scores.filter((s) => s.correctionVerdict === "incorrect").length;
    const flagsWithEvidence = attemptFlags.filter((f) => f.evidenceLine != null).length;
    lines.push(
      [
        csvCell(rid),
        csvCell(shortId(a.attemptId)),
        csvCell(shortId(params.courseId)),
        csvCell(shortId(a.caseId)),
        csvCell(c?.slug ?? ""),
        csvCell(c?.noteType ?? ""),
        csvCell(c?.taxonomyVersion ?? ""),
        csvCell(String(errorsPlanted)),
        csvCell(String(errorsCaught)),
        csvCell(String(criticalPlanted)),
        csvCell(String(criticalCaught)),
        csvCell(String(falseFlags)),
        csvCell(typeAcc === null ? "" : typeAcc.toFixed(4)),
        csvCell(String(correctionCorrect)),
        csvCell(String(correctionPartial)),
        csvCell(String(correctionIncorrect)),
        csvCell(String(a.signed)),
        csvCell(a.signedWithCriticalError === null ? "" : String(a.signedWithCriticalError)),
        csvCell(String(transcriptSearchesByAttempt.get(a.attemptId) ?? 0)),
        csvCell(String(flagsWithEvidence)),
        csvCell(a.timeToSignSeconds === null ? "" : String(a.timeToSignSeconds)),
        csvCell(a.confidenceRating === null ? "" : String(a.confidenceRating)),
        csvCell(a.startedAt.toISOString()),
        csvCell(a.submittedAt?.toISOString() ?? ""),
      ].join(","),
    );
  }
  return lines.join("\n") + "\n";
}

function buildScribeFlagsCsv(params: {
  flags: Array<{
    flagId: string;
    attemptId: string;
    code: string;
    subtype: string | null;
    severity: string;
    correction: string;
    evidenceLine: number | null;
    matchedErrorId: string | null;
  }>;
  ridByAttempt: Map<string, string>;
  scribeAttemptToCaseId: Map<string, string>;
}): string {
  const header = [
    "research_id",
    "scribe_attempt_id",
    "scribe_case_id",
    "flag_id",
    "matched_error_id",
    "student_code",
    "student_subtype",
    "student_severity",
    "correction_text",
    "evidence_line",
  ];
  const lines = [header.join(",")];
  for (const f of params.flags) {
    const rid = params.ridByAttempt.get(f.attemptId);
    if (!rid) continue;
    lines.push(
      [
        csvCell(rid),
        csvCell(shortId(f.attemptId)),
        csvCell(shortId(params.scribeAttemptToCaseId.get(f.attemptId) ?? "")),
        csvCell(shortId(f.flagId)),
        csvCell(f.matchedErrorId ?? ""),
        csvCell(f.code),
        csvCell(f.subtype ?? ""),
        csvCell(f.severity),
        csvCell(redactPhi(f.correction)),
        csvCell(f.evidenceLine === null ? "" : String(f.evidenceLine)),
      ].join(","),
    );
  }
  return lines.join("\n") + "\n";
}

function slugify(name: string): string {
  return (
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 48) || "course"
  );
}
