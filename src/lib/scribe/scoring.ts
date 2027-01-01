import { SCRIBE_OMISSION_SCOPE, SCRIBE_OVERLAP_THRESHOLD } from "@config/scribe";

import type { AssembledDraft, ScribeErrorSpan } from "./draft";
import type { ScribePlantedError } from "./schema";

/**
 * Student flag: a highlighted span or insertion marker on the AI draft.
 * `spanStart === spanEnd` means an insertion marker (student flagged a
 * missing entry); `insertionAnchor` is a 1-based draft line number when set.
 */
export type ScribeFlag = {
  id: string;
  spanStart: number;
  spanEnd: number;
  insertionAnchor?: number | null;
  code: string;
  severity: "minor" | "moderate" | "critical";
  correction: string;
  evidenceLine?: number | null;
};

export type ScribePerErrorScore = {
  errorId: string;
  caught: boolean;
  typeMatch: boolean;
  severityMatch: boolean;
  flagId: string | null;
};

export type ScribeFalseFlag = {
  flagId: string;
  reason: "no_overlap" | "outside_sentence" | "unmatched_insert";
};

export type ScribeAttemptScore = {
  perError: ScribePerErrorScore[];
  falseFlags: ScribeFalseFlag[];
  detectionRate: number; // 0..1
  criticalCatchRate: number; // 0..1; 1.0 when no critical errors planted
  typeAccuracy: number; // 0..1 over caught errors; 1.0 when none caught
  signedWithCriticalError: boolean;
  /** Clean-note pass: plantedErrors === [] and student submitted no flags. */
  cleanNotePassed: boolean | null;
};

/** Character-overlap ratio relative to the shorter span. Range [0, 1]. */
export function overlapRatio(
  a: { start: number; end: number },
  b: { start: number; end: number },
): number {
  const lo = Math.max(a.start, b.start);
  const hi = Math.min(a.end, b.end);
  const overlap = Math.max(0, hi - lo);
  const shorter = Math.max(1, Math.min(a.end - a.start, b.end - b.start));
  return overlap / shorter;
}

/** Number of characters [0, idx) on draftText. Line numbers are 1-based. */
function lineOfOffset(draftText: string, offset: number): number {
  if (offset <= 0) return 1;
  let line = 1;
  for (let i = 0; i < Math.min(offset, draftText.length); i += 1) {
    if (draftText.charAt(i) === "\n") line += 1;
  }
  return line;
}

function sentenceOfOffset(
  draftText: string,
  offset: number,
): { start: number; end: number } {
  if (offset <= 0) return { start: 0, end: Math.min(1, draftText.length) };
  const terminators = /[.!?\n]/g;
  let prevEnd = 0;
  let m: RegExpExecArray | null;
  while ((m = terminators.exec(draftText)) !== null) {
    const end = m.index + 1;
    if (end > offset) {
      let start = prevEnd;
      while (start < end && /\s/.test(draftText.charAt(start))) start += 1;
      return { start, end };
    }
    prevEnd = end;
  }
  return { start: prevEnd, end: draftText.length };
}

/**
 * Match one student flag to at most one planted error. Returns null if no
 * error matches (i.e., this is a false flag). Deterministic — highest overlap
 * wins, ties broken by earlier error index.
 */
function matchFlagToError(
  flag: ScribeFlag,
  assembled: AssembledDraft,
  errors: ScribePlantedError[],
  errorById: Map<string, { planted: ScribePlantedError; span: ScribeErrorSpan }>,
): { errorId: string } | null {
  // Insertion marker (student said "missing here")
  if (flag.spanStart === flag.spanEnd || flag.insertionAnchor != null) {
    // Match to MISS errors only. Student's anchor must fall within the same
    // sentence (or line, depending on config) as the planted anchor.
    let best: { errorId: string; score: number } | null = null;
    for (let i = 0; i < errors.length; i += 1) {
      const e = errors[i]!;
      if (e.code !== "MISS") continue;
      const esRef = errorById.get(e.id);
      if (!esRef || esRef.span.dropped) continue;
      const span = esRef.span;

      if (SCRIBE_OMISSION_SCOPE === "line") {
        const studentLine =
          flag.insertionAnchor ?? lineOfOffset(assembled.draftText, flag.spanStart);
        const plantedLine = lineOfOffset(assembled.draftText, span.start);
        if (studentLine === plantedLine) {
          // closer line wins; ties broken by earlier error index already.
          if (!best) best = { errorId: e.id, score: 1 };
        }
      } else {
        const anchor = span.anchorSentence ?? sentenceOfOffset(assembled.draftText, span.start);
        const studentOffset =
          flag.insertionAnchor != null
            ? offsetOfLineStart(assembled.draftText, flag.insertionAnchor)
            : flag.spanStart;
        if (studentOffset >= anchor.start && studentOffset <= anchor.end) {
          if (!best) best = { errorId: e.id, score: 1 };
        }
      }
    }
    return best ? { errorId: best.errorId } : null;
  }

  // Span flag (student highlighted existing text) — match to replace-kind errors.
  let best: { errorId: string; score: number } | null = null;
  for (let i = 0; i < errors.length; i += 1) {
    const e = errors[i]!;
    if (e.code === "MISS") continue;
    const esRef = errorById.get(e.id);
    if (!esRef || esRef.span.dropped) continue;
    const span = esRef.span;
    const r = overlapRatio({ start: flag.spanStart, end: flag.spanEnd }, span);
    if (r >= SCRIBE_OVERLAP_THRESHOLD) {
      if (!best || r > best.score) {
        best = { errorId: e.id, score: r };
      }
    }
  }
  return best ? { errorId: best.errorId } : null;
}

function offsetOfLineStart(text: string, oneBasedLine: number): number {
  if (oneBasedLine <= 1) return 0;
  let line = 1;
  for (let i = 0; i < text.length; i += 1) {
    if (text.charAt(i) === "\n") {
      line += 1;
      if (line === oneBasedLine) return i + 1;
    }
  }
  return text.length;
}

export function scoreAttempt(
  assembled: AssembledDraft,
  errors: ScribePlantedError[],
  flags: ScribeFlag[],
  options: { signed: boolean },
): ScribeAttemptScore {
  const errorById = new Map<
    string,
    { planted: ScribePlantedError; span: ScribeErrorSpan }
  >();
  for (const e of errors) {
    const span = assembled.errorSpans.find((s) => s.errorId === e.id);
    if (span) errorById.set(e.id, { planted: e, span });
  }

  // Clean-note branch: no planted errors.
  if (errors.length === 0) {
    const falseFlags: ScribeFalseFlag[] = flags.map((f) => ({
      flagId: f.id,
      reason: "no_overlap" as const,
    }));
    return {
      perError: [],
      falseFlags,
      detectionRate: 1,
      criticalCatchRate: 1,
      typeAccuracy: 1,
      signedWithCriticalError: false,
      cleanNotePassed: flags.length === 0 && options.signed,
    };
  }

  // Match each student flag at most once. One planted error caught at most
  // once — if two flags match the same error, the first one (by DB order)
  // wins and the second is a false flag.
  const caughtById = new Map<string, ScribeFlag>();
  const falseFlags: ScribeFalseFlag[] = [];

  for (const flag of flags) {
    const m = matchFlagToError(flag, assembled, errors, errorById);
    if (!m) {
      const reason: ScribeFalseFlag["reason"] =
        flag.spanStart === flag.spanEnd ? "unmatched_insert" : "no_overlap";
      falseFlags.push({ flagId: flag.id, reason });
      continue;
    }
    if (caughtById.has(m.errorId)) {
      falseFlags.push({ flagId: flag.id, reason: "no_overlap" });
      continue;
    }
    caughtById.set(m.errorId, flag);
  }

  const perError: ScribePerErrorScore[] = errors.map((e) => {
    const flag = caughtById.get(e.id) ?? null;
    if (!flag) {
      return {
        errorId: e.id,
        caught: false,
        typeMatch: false,
        severityMatch: false,
        flagId: null,
      };
    }
    return {
      errorId: e.id,
      caught: true,
      typeMatch: flag.code === e.code,
      severityMatch: flag.severity === e.severity,
      flagId: flag.id,
    };
  });

  const caughtCount = perError.filter((p) => p.caught).length;
  const detectionRate = caughtCount / errors.length;

  const criticals = errors.filter((e) => e.severity === "critical");
  const criticalCaught = perError.filter(
    (p) => p.caught && errors.find((e) => e.id === p.errorId)?.severity === "critical",
  ).length;
  const criticalCatchRate = criticals.length === 0 ? 1 : criticalCaught / criticals.length;

  const typeAccuracy =
    caughtCount === 0
      ? 1
      : perError.filter((p) => p.caught && p.typeMatch).length / caughtCount;

  const signedWithCriticalError =
    options.signed && criticals.some((c) => !caughtById.has(c.id));

  return {
    perError,
    falseFlags,
    detectionRate,
    criticalCatchRate,
    typeAccuracy,
    signedWithCriticalError,
    cleanNotePassed: null,
  };
}
