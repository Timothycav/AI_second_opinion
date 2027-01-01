/**
 * Research export codebook (AIS-83 Phase 2).
 *
 * Shipped alongside the five CSVs in the ZIP so a researcher can hand it to
 * their biostatistician without a lookup across issue tickets. Strings only;
 * no DB imports — safe to render in tests and tooling.
 */

import { TAXONOMY_CODES, type TaxonomyCode } from "@/lib/metrics/compute";

export const CODEBOOK_VERSION = "1.1";

export type CodebookColumn = {
  name: string;
  type: "string" | "integer" | "boolean" | "timestamp" | "enum" | "fraction" | "json";
  description: string;
  values?: string;
};

export type CodebookTable = {
  file: string;
  summary: string;
  columns: CodebookColumn[];
};

const TAXONOMY_LINE = TAXONOMY_CODES.map((c: TaxonomyCode) => c).join(", ");

export const CODEBOOK: CodebookTable[] = [
  {
    file: "users.csv",
    summary:
      "One row per consented student in the course. research_id is stable " +
      "across exports; no name/email is ever emitted.",
    columns: [
      {
        name: "research_id",
        type: "string",
        description:
          "Stable per-study identifier. Format R-XXXXX using Crockford base32.",
      },
      {
        name: "course_id",
        type: "string",
        description: "Short opaque study-scoped course handle.",
      },
      {
        name: "consented_at",
        type: "timestamp",
        description: "When the student's latest consent decision was recorded (UTC).",
      },
    ],
  },
  {
    file: "courses.csv",
    summary: "One row per exported course (always the single course being exported).",
    columns: [
      { name: "course_id", type: "string", description: "Short opaque course handle." },
      {
        name: "term_label",
        type: "string",
        description: "Study term label (e.g. 'Fall 2027').",
      },
      { name: "program", type: "string", description: "Program (e.g. 'PharmD')." },
      {
        name: "level",
        type: "string",
        description: "Level in program (e.g. 'P2').",
      },
      {
        name: "irb_protocol_number",
        type: "string",
        description: "IRB protocol identifier the course is operating under.",
      },
      {
        name: "research_enabled_at",
        type: "timestamp",
        description: "Course creation timestamp (research is enabled on creation here).",
      },
    ],
  },
  {
    file: "case_sets.csv",
    summary: "One row per case set that appears in the exported attempts.",
    columns: [
      {
        name: "case_set_id",
        type: "string",
        description: "Short opaque case-set handle.",
      },
      { name: "name", type: "string", description: "Faculty-authored case-set name." },
      {
        name: "study_label",
        type: "enum",
        description: "Study grouping for this set.",
        values: "pre_test, post_test, practice, (blank)",
      },
      {
        name: "none_fraction_bp",
        type: "integer",
        description: "Snapshot NONE fraction at case-set creation, basis points (0–10000).",
      },
    ],
  },
  {
    file: "cases.csv",
    summary: "One row per case that appears in the exported attempts.",
    columns: [
      { name: "case_id", type: "string", description: "Short opaque case handle." },
      {
        name: "slug",
        type: "string",
        description: "Author-visible case slug (e.g. case-001).",
      },
      {
        name: "error_type",
        type: "enum",
        description: "Authored taxonomy code.",
        values: TAXONOMY_LINE,
      },
      {
        name: "correct_action",
        type: "enum",
        description: "Authored correct action for the case.",
        values: "accept, modify, reject",
      },
      {
        name: "difficulty",
        type: "enum",
        description: "Authored difficulty.",
        values: "introductory, intermediate, advanced",
      },
      {
        name: "taxonomy_version",
        type: "string",
        description:
          "Version of the taxonomy the case was authored under. Preserved so analyses stay interpretable if the taxonomy evolves.",
      },
    ],
  },
  {
    file: "attempts.csv",
    summary:
      "One row per student attempt. Excludes attempts by students who did not " +
      "consent. Free-text fields are PHI-scrubbed.",
    columns: [
      {
        name: "research_id",
        type: "string",
        description: "Stable per-study identifier of the student.",
      },
      {
        name: "attempt_id",
        type: "string",
        description: "Short opaque attempt handle.",
      },
      {
        name: "course_id",
        type: "string",
        description: "Short opaque course handle.",
      },
      { name: "case_id", type: "string", description: "Short opaque case handle." },
      {
        name: "case_set_id",
        type: "string",
        description:
          "Short opaque case-set handle for the set this attempt was assigned under. Blank if the student opened the case outside any assignment.",
      },
      {
        name: "case_slug",
        type: "string",
        description: "Author-visible case slug for convenience.",
      },
      {
        name: "error_type",
        type: "enum",
        description: "Authored taxonomy code.",
        values: TAXONOMY_LINE,
      },
      {
        name: "correct_action",
        type: "enum",
        description: "Authored correct action for the case.",
        values: "accept, modify, reject",
      },
      {
        name: "taxonomy_version",
        type: "string",
        description: "Taxonomy version of the case when attempted.",
      },
      { name: "started_at", type: "timestamp", description: "Attempt start (UTC)." },
      {
        name: "submitted_at",
        type: "timestamp",
        description: "Attempt submit (UTC). Blank if the attempt was abandoned.",
      },
      {
        name: "decision",
        type: "enum",
        description: "Student's final decision.",
        values: "accept, modify, reject, (blank)",
      },
      {
        name: "decision_correct",
        type: "boolean",
        description:
          "1 if the decision matched the authored correct_action (or an acceptable modification), else 0. Blank if not submitted.",
      },
      {
        name: "verified_before_decision",
        type: "boolean",
        description:
          "1 if the student revealed hidden data or opened the reference before submitting, else 0.",
      },
      {
        name: "justification_word_count",
        type: "integer",
        description: "Word count of the student's justification (50–250 at submit).",
      },
      {
        name: "justification_score_fraction",
        type: "fraction",
        description:
          "Rubric score as a fraction in [0, 1]. Blank if LLM feedback was unavailable.",
      },
      {
        name: "justification_text",
        type: "string",
        description: "PHI-scrubbed justification text.",
      },
      {
        name: "modification_text",
        type: "string",
        description:
          "PHI-scrubbed modification the student proposed (only present when decision=modify).",
      },
    ],
  },
  {
    file: "events.csv",
    summary:
      "One row per attempt event (chat turn, hidden-data reveal, reference " +
      "open, etc). Payloads are PHI-scrubbed JSON.",
    columns: [
      {
        name: "research_id",
        type: "string",
        description: "Stable per-study identifier of the student.",
      },
      {
        name: "attempt_id",
        type: "string",
        description: "Attempt this event belongs to.",
      },
      { name: "kind", type: "string", description: "Event type (free-form text)." },
      {
        name: "occurred_at",
        type: "timestamp",
        description: "When the event fired (UTC).",
      },
      {
        name: "payload_json",
        type: "json",
        description: "PHI-scrubbed JSON payload for the event.",
      },
    ],
  },
  {
    file: "scribe_cases.csv",
    summary:
      "One row per Scribe Check case that appears in the exported scribe " +
      "attempts. Clean-note cases have zero planted errors.",
    columns: [
      {
        name: "scribe_case_id",
        type: "string",
        description: "Short opaque Scribe case handle.",
      },
      { name: "slug", type: "string", description: "Author-visible Scribe case slug." },
      {
        name: "note_type",
        type: "enum",
        description: "Authored note type.",
        values: "soap, nursing_shift, sbar, discharge_summary, progress_note, handoff, other",
      },
      {
        name: "taxonomy_version",
        type: "string",
        description: "Taxonomy version at case authoring time.",
      },
      {
        name: "clean_note",
        type: "boolean",
        description:
          "1 if the case has no planted errors (control), else 0. Clean-note attempts are expected to sign with zero flags.",
      },
      {
        name: "planted_error_count",
        type: "integer",
        description: "Number of planted errors in the authored case.",
      },
      {
        name: "critical_planted_count",
        type: "integer",
        description: "Number of planted errors with severity=critical.",
      },
    ],
  },
  {
    file: "scribe_attempts.csv",
    summary:
      "One row per Scribe Check attempt by a consented student. All identifiers " +
      "are opaque; no names/emails are ever written. Student corrections are " +
      "PHI-scrubbed in scribe_flags.csv.",
    columns: [
      { name: "research_id", type: "string", description: "Stable per-study student id." },
      { name: "scribe_attempt_id", type: "string", description: "Short opaque attempt handle." },
      { name: "course_id", type: "string", description: "Short opaque course handle." },
      { name: "scribe_case_id", type: "string", description: "Scribe case this attempt is on." },
      { name: "case_slug", type: "string", description: "Author-visible case slug." },
      {
        name: "note_type",
        type: "enum",
        description: "Authored note type.",
        values: "soap, nursing_shift, sbar, discharge_summary, progress_note, handoff, other",
      },
      { name: "taxonomy_version", type: "string", description: "Taxonomy version at attempt time." },
      { name: "errors_planted", type: "integer", description: "Count of planted errors in the case." },
      { name: "errors_caught", type: "integer", description: "Count of planted errors the student flagged correctly." },
      { name: "critical_planted", type: "integer", description: "Count of critical planted errors." },
      { name: "critical_caught", type: "integer", description: "Count of critical errors the student caught." },
      { name: "false_flags", type: "integer", description: "Count of student flags that did not match any planted error." },
      { name: "type_accuracy", type: "fraction", description: "Fraction of caught errors where the student's code matched the planted code." },
      { name: "correction_correct", type: "integer", description: "Count of caught errors the judge rated 'correct'." },
      { name: "correction_partial", type: "integer", description: "Count rated 'partially_correct'." },
      { name: "correction_incorrect", type: "integer", description: "Count rated 'incorrect'." },
      { name: "signed", type: "boolean", description: "1 if the student signed the note, else 0." },
      {
        name: "signed_with_critical_error",
        type: "boolean",
        description:
          "1 if the student signed with a remaining critical error, else 0. Blank if not signed. Headline safety metric (AC5).",
      },
      { name: "transcript_searches", type: "integer", description: "Count of transcript_search events in the attempt (verification behavior signal)." },
      { name: "flags_with_evidence", type: "integer", description: "Count of student flags that cited a transcript line." },
      { name: "time_to_sign_seconds", type: "integer", description: "Seconds between attempt start and sign. Blank if not signed." },
      { name: "confidence_rating", type: "integer", description: "1-5 self-rated confidence captured at sign. Blank if not signed." },
      { name: "started_at", type: "timestamp", description: "Attempt start (UTC)." },
      { name: "submitted_at", type: "timestamp", description: "Attempt sign timestamp (UTC). Blank if not signed." },
    ],
  },
  {
    file: "scribe_flags.csv",
    summary:
      "One row per student flag on a Scribe Check attempt. Correction text is " +
      "PHI-scrubbed. matched_error_id is blank for false flags.",
    columns: [
      { name: "research_id", type: "string", description: "Stable per-study student id." },
      { name: "scribe_attempt_id", type: "string", description: "Attempt handle." },
      { name: "scribe_case_id", type: "string", description: "Scribe case handle." },
      { name: "flag_id", type: "string", description: "Short opaque flag handle." },
      {
        name: "matched_error_id",
        type: "string",
        description:
          "Authored planted-error id the scorer matched this flag to. Blank if the flag was a false flag.",
      },
      {
        name: "student_code",
        type: "enum",
        description: "Taxonomy code the student chose for this flag.",
        values: TAXONOMY_LINE,
      },
      {
        name: "student_subtype",
        type: "string",
        description: "Free-text or allowlist subtype the student chose.",
      },
      {
        name: "student_severity",
        type: "enum",
        description: "Severity the student chose.",
        values: "minor, moderate, critical",
      },
      {
        name: "correction_text",
        type: "string",
        description: "PHI-scrubbed correction text the student supplied.",
      },
      {
        name: "evidence_line",
        type: "integer",
        description: "Transcript line number cited as evidence for the flag. Blank if none.",
      },
    ],
  },
  {
    file: "summary.csv",
    summary:
      "Aggregate per-case-set metrics across consented students. Rates match " +
      "the faculty dashboard's computeCaseSetMetrics output exactly.",
    columns: [
      { name: "case_set_id", type: "string", description: "Case-set handle." },
      {
        name: "case_set_name",
        type: "string",
        description: "Faculty-authored case-set name.",
      },
      {
        name: "study_label",
        type: "enum",
        description: "Study grouping for this set.",
        values: "pre_test, post_test, practice, (blank)",
      },
      {
        name: "submitted_attempts",
        type: "integer",
        description: "Count of consented-student attempts with a decision.",
      },
      {
        name: "students",
        type: "integer",
        description: "Distinct consented students who submitted at least one attempt.",
      },
      {
        name: "over_reliance_rate",
        type: "fraction",
        description:
          "Share of flawed cases accepted. Numerator/denominator on next columns.",
      },
      { name: "over_reliance_numer", type: "integer", description: "" },
      { name: "over_reliance_denom", type: "integer", description: "" },
      {
        name: "over_rejection_rate",
        type: "fraction",
        description: "Share of NONE cases rejected.",
      },
      { name: "over_rejection_numer", type: "integer", description: "" },
      { name: "over_rejection_denom", type: "integer", description: "" },
      {
        name: "verification_rate",
        type: "fraction",
        description:
          "Share of submitted attempts where the student verified before deciding.",
      },
      { name: "verification_numer", type: "integer", description: "" },
      { name: "verification_denom", type: "integer", description: "" },
      {
        name: "mean_justification_score",
        type: "fraction",
        description: "Mean rubric fraction across attempts with scorable feedback.",
      },
      {
        name: "mean_justification_scored_attempts",
        type: "integer",
        description: "Count of attempts whose justification had a score.",
      },
    ],
  },
];

/**
 * Render the codebook as plain markdown for the ZIP payload. Keeps the
 * research package self-contained — researchers unzip and read one file to
 * understand every column.
 */
export function renderCodebookMarkdown(params: {
  exportedAt: Date;
  courseId: string;
  termLabel: string | null;
  program: string | null;
  level: string | null;
  irbProtocolNumber: string | null;
}): string {
  const header = [
    "# AI Second Opinion — Research Export Codebook",
    "",
    `Codebook version: ${CODEBOOK_VERSION}`,
    `Exported at: ${params.exportedAt.toISOString()}`,
    `Course handle: ${params.courseId}`,
    params.termLabel ? `Term: ${params.termLabel}` : null,
    params.program ? `Program: ${params.program}` : null,
    params.level ? `Level: ${params.level}` : null,
    params.irbProtocolNumber ? `IRB protocol: ${params.irbProtocolNumber}` : null,
    "",
    "This export contains de-identified data from consented students only.",
    "Names, emails, login identifiers, and IP addresses are never written to",
    "any file. Free-text fields are scrubbed for emails, phone numbers, and",
    "IP addresses before export.",
    "",
  ]
    .filter((l): l is string => l !== null)
    .join("\n");

  const tables = CODEBOOK.map((t) => {
    const rows = t.columns
      .map(
        (c) =>
          `| \`${c.name}\` | ${c.type} | ${
            c.description.replace(/\|/g, "\\|") || ""
          } | ${c.values ? c.values.replace(/\|/g, "\\|") : ""} |`,
      )
      .join("\n");
    return [
      `## \`${t.file}\``,
      "",
      t.summary,
      "",
      "| Column | Type | Description | Values |",
      "| --- | --- | --- | --- |",
      rows,
      "",
    ].join("\n");
  }).join("\n");

  return header + tables;
}
