import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { requireSession } from "@/lib/server/auth/session";
import { StoredFeedback } from "@/lib/attempts/justification";
import { listEvents, loadOwnedAttempt } from "@/lib/attempts/server";
import { rowToCase } from "@/lib/cases/model";
import {
  taxonomyCheck,
  taxonomyDefinition,
  taxonomyDisplay,
} from "@/lib/taxonomy/labels";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Debrief screen (AIS-8). Only reachable after the attempt is submitted.
 *
 * Shows:
 *   - Student's decision + whether it matched the authored correct_action.
 *   - Planted error type + taxonomy label (if any).
 *   - key_cue and whether the student opened the is_key_cue hidden_data item.
 *   - Expert rationale.
 *   - Rubric scores + AI coaching comment (or "feedback unavailable").
 *
 * None of these fields are sent to the student before submit — see
 * src/app/student/attempts/[id]/page.tsx and the leak-audit note in
 * src/lib/attempts/scoring.ts.
 */

const DECISION_LABEL: Record<string, string> = {
  accept: "Accepted",
  modify: "Modified",
  reject: "Rejected",
};

const SCORE_REASON_LABEL: Record<string, string> = {
  matches_correct_action: "Your action matched the expert decision.",
  matches_correct_action_and_modification:
    "Your action and your modification matched the expert decision.",
  wrong_action: "Your action did not match the expert decision.",
  modification_does_not_match:
    "Your action matched, but your modification did not include one of the key changes.",
  modification_text_missing:
    "Your action matched but no modification was recorded.",
};

export default async function DebriefPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await requireSession("student");
  const { id } = await params;

  const loaded = await loadOwnedAttempt(id, session.uid);
  if (!loaded.ok) notFound();

  // Guard: the debrief MUST NOT render until the attempt is submitted.
  // Anyone hitting the URL mid-attempt gets bounced back into the flow.
  if (!loaded.attempt.submittedAt) {
    redirect(`/student/attempts/${loaded.attempt.id}`);
  }

  const authored = rowToCase(loaded.case);

  // Did the student open the hidden_data item(s) marked is_key_cue?
  const events = await listEvents(loaded.attempt.id);
  const openedLabels = new Set<string>();
  for (const e of events) {
    if (e.kind === "reveal_hidden") {
      const label = (e.payload as { label?: unknown } | null)?.label;
      if (typeof label === "string") openedLabels.add(label);
    }
  }
  const keyCueItems = authored.hidden_data.filter((h) => h.is_key_cue);
  const openedAllKeyCues =
    keyCueItems.length > 0 && keyCueItems.every((h) => openedLabels.has(h.label));
  const openedAnyKeyCue = keyCueItems.some((h) => openedLabels.has(h.label));

  // Parse stored feedback (if any). Validate with Zod so a corrupt row
  // degrades gracefully to "unavailable" rather than crashing the page.
  const rawFeedback = loaded.attempt.justificationFeedback;
  const feedbackStatus = loaded.attempt.justificationFeedbackStatus ?? "unknown";
  const feedbackParsed =
    rawFeedback && feedbackStatus === "ok"
      ? StoredFeedback.safeParse(rawFeedback)
      : null;
  const feedback = feedbackParsed?.success ? feedbackParsed.data : null;

  const decision = loaded.attempt.decision ?? "accept";
  const decisionCorrect = loaded.attempt.decisionCorrect === 1;
  const scoreReason = loaded.attempt.decisionScoreReason ?? "";

  return (
    <main className="page page-md pb-16">
      <header className="page-header">
        <div>
          <span className="eyebrow">Debrief</span>
          <h1 className="page-title">{authored.title}</h1>
        </div>
        <Link href="/student" className="btn btn-ghost btn-sm">
          ← Back to cases
        </Link>
      </header>

      {/* Decision result */}
      <section
        className={`rounded-lg border p-5 shadow-card ${
          decisionCorrect
            ? "border-emerald-300 bg-emerald-50"
            : "border-amber-300 bg-amber-50"
        }`}
      >
        <div className="flex items-center gap-2">
          <span
            className={`badge ${decisionCorrect ? "bg-emerald-600 text-white" : "bg-amber-600 text-white"}`}
          >
            {decisionCorrect ? "Matches expert" : "Does not match"}
          </span>
          <span className="eyebrow">Your decision</span>
        </div>
        <p className="mt-3 text-lg font-semibold text-ink-900">
          {DECISION_LABEL[decision] ?? decision}
          {decision === "modify" && loaded.attempt.modificationText && (
            <>
              :{" "}
              <span className="font-normal text-ink-800">
                {loaded.attempt.modificationText}
              </span>
            </>
          )}
        </p>
        {scoreReason && (
          <p className="mt-2 text-sm text-ink-700">
            {SCORE_REASON_LABEL[scoreReason] ?? scoreReason}
          </p>
        )}
        <p className="mt-3 text-xs uppercase tracking-wide text-ink-600">
          Expert action:{" "}
          {DECISION_LABEL[authored.correct_action] ?? authored.correct_action}
        </p>
      </section>

      {/* Planted error */}
      <section className="card">
        <h2 className="eyebrow">Failure mode</h2>
        <p className="mt-2 text-sm font-semibold text-ink-800">
          {taxonomyDisplay(authored.error_type)}
        </p>
        {taxonomyDefinition(authored.error_type) ? (
          <p className="mt-1 text-sm leading-6 text-ink-700">
            {taxonomyDefinition(authored.error_type)}
          </p>
        ) : null}
        {taxonomyCheck(authored.error_type) ? (
          <p className="mt-1 text-xs leading-6 text-ink-600">
            <span className="font-semibold uppercase tracking-wide text-ink-500">
              What to check:
            </span>{" "}
            {taxonomyCheck(authored.error_type)}
          </p>
        ) : null}
        <div className="mt-3">
          <div className="eyebrow">Key cue</div>
          <p className="mt-1 text-sm leading-6 text-ink-800">{authored.key_cue}</p>
        </div>
        {keyCueItems.length > 0 && (
          <div className="mt-3 rounded-md border border-ink-200 bg-ink-50 p-3 text-xs leading-5 text-ink-700">
            {openedAllKeyCues ? (
              <>You opened every key-cue data item during the attempt.</>
            ) : openedAnyKeyCue ? (
              <>
                You opened{" "}
                {keyCueItems.filter((h) => openedLabels.has(h.label)).length} of{" "}
                {keyCueItems.length} key-cue data items.
              </>
            ) : (
              <>You did not open the key-cue data items during the attempt.</>
            )}
          </div>
        )}
      </section>

      {/* Expert rationale */}
      <section className="card">
        <h2 className="eyebrow">Expert rationale</h2>
        <p className="mt-2 whitespace-pre-wrap text-sm leading-7 text-ink-800">
          {authored.expert_rationale}
        </p>
      </section>

      {/* Rubric + LLM feedback */}
      <section className="card">
        <h2 className="eyebrow">Justification feedback</h2>
        {feedback ? (
          <>
            <p className="mt-2 text-sm leading-6 text-ink-800">{feedback.comment}</p>
            <div className="mt-4 flex items-baseline justify-between">
              <span className="eyebrow">Rubric</span>
              <span className="text-xs font-medium text-ink-700">
                Score {feedback.total_awarded} / {feedback.total_possible}
              </span>
            </div>
            <ul className="mt-2 flex flex-col gap-2">
              {feedback.scores.map((s) => (
                <li
                  key={s.criterion}
                  className="rounded-md border border-ink-200 bg-ink-50 p-3 text-sm"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-ink-800">{s.criterion}</span>
                    <span className="text-xs text-ink-600">
                      {s.awarded} / {s.max_points}
                    </span>
                  </div>
                  {s.comment && (
                    <p className="mt-1 text-xs leading-5 text-ink-600">{s.comment}</p>
                  )}
                </li>
              ))}
            </ul>
          </>
        ) : (
          <p className="mt-2 text-sm text-ink-600">
            Feedback is unavailable
            {feedbackStatus === "invalid_json" && " (the grading response was malformed)"}
            {feedbackStatus === "llm_error" && " (the grading service was unreachable)"}
            . Your submission was recorded.
          </p>
        )}
      </section>

      <Link href="/student" className="btn btn-secondary btn-sm self-start">
        ← Back to cases
      </Link>
    </main>
  );
}
