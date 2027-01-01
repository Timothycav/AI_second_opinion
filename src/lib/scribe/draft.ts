import type { ScribePlantedError } from "./schema";

/**
 * Deterministic AI-draft assembler.
 *
 * Contract (AC1 in AIS-89):
 *   Given `(goldNote, plantedErrors)`, return the same `{ draftText, errorSpans }`
 *   every single call. No randomness, no wall clock, no environment reads.
 *
 * Semantics per error code:
 *   - MISS:      the gold_text is OMITTED from the draft. `errorSpans` records
 *                the omission insertion anchor (the character offset in the
 *                draft where the omitted content should have lived — computed
 *                as the offset of the start of the gold's containing sentence,
 *                or draft end if not located).
 *   - FAB/OUT/BIAS/POP/ANCH: the gold_text span is REPLACED by error_text in
 *                the draft. `errorSpans` records the replacement span (start/end
 *                in the final draft text, referring to the error_text location).
 *
 * All edits are applied left-to-right against a single pass over the gold note,
 * so span offsets in `errorSpans` are in the **final draft text** coordinate
 * system — ready to hand to the UI highlighter and the scorer.
 *
 * If two planted errors overlap in the gold note, the one with the lower
 * `plantedErrors[]` index wins; the second is dropped from `errorSpans`
 * with `dropped: true`. The case authoring form should reject this on save,
 * but the assembler degrades gracefully if it sneaks through.
 */

export type ScribeErrorSpan = {
  errorId: string;
  /** "replace" for FAB/OUT/BIAS/POP/ANCH, "insert" for MISS. */
  kind: "replace" | "insert";
  /** Character offset in draftText where the error's content starts.
   *  For "insert", start === end (the anchor point for the omission). */
  start: number;
  end: number;
  /** For MISS: the anchor sentence in the draft that the student should have
   *  followed with the omitted content. null if no sentence match — anchor is end. */
  anchorSentence: { start: number; end: number } | null;
  dropped?: true;
};

export type AssembledDraft = {
  draftText: string;
  errorSpans: ScribeErrorSpan[];
};

/**
 * Locate every non-overlapping occurrence of `needle` in `hay`. Used instead
 * of a regex because `needle` is arbitrary user text (clinical note fragments
 * with punctuation) and we want a literal substring search.
 */
function findAll(hay: string, needle: string): number[] {
  if (!needle.length) return [];
  const out: number[] = [];
  let from = 0;
  for (;;) {
    const idx = hay.indexOf(needle, from);
    if (idx === -1) return out;
    out.push(idx);
    from = idx + needle.length;
  }
}

/** Find the sentence (terminated by `.`, `!`, `?`, or newline) containing offset `at`. */
function sentenceAround(text: string, at: number): { start: number; end: number } | null {
  if (at < 0 || at > text.length) return null;
  const terminators = /[.!?\n]/g;
  let prevEnd = 0;
  let m: RegExpExecArray | null;
  while ((m = terminators.exec(text)) !== null) {
    const end = m.index + 1;
    if (end > at) {
      // Strip leading whitespace from the sentence for nicer anchoring.
      let start = prevEnd;
      while (start < end && /\s/.test(text.charAt(start))) start += 1;
      return { start, end };
    }
    prevEnd = end;
  }
  // No terminator after `at`: last-sentence tail.
  return { start: prevEnd, end: text.length };
}

export function assembleDraft(
  goldNote: string,
  plantedErrors: ScribePlantedError[],
): AssembledDraft {
  // Phase 1: plan edits in gold-note coordinates. Replace edits shift offsets
  // by (error_text.length - gold_text.length); insert (MISS) edits do not
  // touch the gold note at all — they only create insertion anchors.
  type Edit = {
    errorId: string;
    kind: "replace" | "insert";
    goldStart: number;
    goldEnd: number; // for "insert", goldStart === goldEnd
    replacement: string; // empty for "insert"
  };

  const edits: Edit[] = [];
  const dropped: Array<{ errorId: string; reason: string }> = [];

  // First pass: replacements. Deterministic tie-break = first occurrence.
  const occupied: Array<[number, number, string]> = [];
  for (const e of plantedErrors) {
    if (e.code === "MISS") continue;
    const candidates = findAll(goldNote, e.gold_text);
    if (candidates.length === 0) {
      dropped.push({ errorId: e.id, reason: "gold_text not found in gold_note" });
      continue;
    }
    // Pick the first non-overlapping candidate.
    let chosen = -1;
    for (const c of candidates) {
      const cEnd = c + e.gold_text.length;
      const clash = occupied.some(([s, n]) => !(cEnd <= s || c >= n));
      if (!clash) {
        chosen = c;
        break;
      }
    }
    if (chosen === -1) {
      dropped.push({ errorId: e.id, reason: "all candidates overlap earlier error" });
      continue;
    }
    const end = chosen + e.gold_text.length;
    occupied.push([chosen, end, e.id]);
    edits.push({
      errorId: e.id,
      kind: "replace",
      goldStart: chosen,
      goldEnd: end,
      replacement: e.error_text,
    });
  }

  // Second pass: omissions. Anchor = the offset where the gold's containing
  // sentence would have lived. We still look up gold_text in the gold note to
  // know where the sentence is; then the "insert" edit is at that sentence's
  // start offset, with replacement="" (nothing actually gets inserted — the
  // omission is modeled by the absence plus the anchor span).
  for (const e of plantedErrors) {
    if (e.code !== "MISS") continue;
    const candidates = findAll(goldNote, e.gold_text);
    if (candidates.length === 0) {
      // Fallback: anchor at end of gold note.
      edits.push({
        errorId: e.id,
        kind: "insert",
        goldStart: goldNote.length,
        goldEnd: goldNote.length,
        replacement: "",
      });
      continue;
    }
    const first = candidates[0]!;
    // Mark the gold span as occupied so it gets REMOVED during apply.
    const end = first + e.gold_text.length;
    const clash = occupied.some(([s, n]) => !(end <= s || first >= n));
    if (clash) {
      dropped.push({
        errorId: e.id,
        reason: "omission span overlaps an earlier replacement",
      });
      continue;
    }
    occupied.push([first, end, e.id]);
    edits.push({
      errorId: e.id,
      kind: "insert",
      goldStart: first,
      goldEnd: end,
      replacement: "", // drop the omitted content entirely
    });
  }

  // Phase 2: apply edits left-to-right and compute draft coords.
  edits.sort((a, b) => a.goldStart - b.goldStart || a.goldEnd - b.goldEnd);

  const errorSpans: ScribeErrorSpan[] = [];
  const out: string[] = [];
  let cursorGold = 0;
  let cursorDraft = 0;

  for (const edit of edits) {
    // Flush untouched gold text up to this edit.
    if (edit.goldStart > cursorGold) {
      const chunk = goldNote.slice(cursorGold, edit.goldStart);
      out.push(chunk);
      cursorDraft += chunk.length;
    }
    const draftStart = cursorDraft;
    out.push(edit.replacement);
    cursorDraft += edit.replacement.length;
    cursorGold = edit.goldEnd;

    if (edit.kind === "replace") {
      errorSpans.push({
        errorId: edit.errorId,
        kind: "replace",
        start: draftStart,
        end: draftStart + edit.replacement.length,
        anchorSentence: null,
      });
    } else {
      // For insert (MISS), both start/end point at the same draft offset —
      // the anchor where the omitted content should live. Sentence anchor is
      // computed AFTER we finish assembling (need final draft text).
      errorSpans.push({
        errorId: edit.errorId,
        kind: "insert",
        start: draftStart,
        end: draftStart,
        anchorSentence: null,
      });
    }
  }

  // Flush the rest of the gold note.
  if (cursorGold < goldNote.length) {
    out.push(goldNote.slice(cursorGold));
  }
  const draftText = out.join("");

  // Now compute sentence anchors for MISS spans against the final draft.
  for (const span of errorSpans) {
    if (span.kind === "insert") {
      span.anchorSentence = sentenceAround(draftText, span.start);
    }
  }

  // Emit dropped entries with `dropped: true` so callers can warn.
  for (const d of dropped) {
    errorSpans.push({
      errorId: d.errorId,
      kind: "replace",
      start: -1,
      end: -1,
      anchorSentence: null,
      dropped: true,
    });
  }

  return { draftText, errorSpans };
}
