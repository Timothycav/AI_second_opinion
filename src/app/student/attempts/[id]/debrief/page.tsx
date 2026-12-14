import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { requireSession } from "@/lib/server/auth/session";
import { StoredFeedback } from "@/lib/attempts/justification";
import { listEvents, loadOwnedAttempt } from "@/lib/attempts/server";
import { rowToCase } from "@/lib/cases/model";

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

const ERROR_TYPE_LABELS: Record<string, string> = {
  FAB: "Fabrication",
  OUT: "Out-of-date guideline",
  BIAS: "Biased / inappropriate for population",
  POP: "Population mismatch",
  MISS: "Missed red flag",
  ANCH: "Anchoring on early data",
  NONE: "No planted error",
};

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
    <main className="mx-auto flex max-w-2xl flex-col gap-4 p-3 pb-16 sm:p-6">
      <header className="flex items-center justify-between gap-2">
        <h1 className="text-lg font-semibold tracking-tight sm:text-xl">
          Debrief — {authored.title}
        </h1>
        <Link
          href="/student"
          className="text-xs text-slate-500 underline hover:text-slate-700"
        >
          Back to cases
        </Link>
      </header>

      {/* Decision result */}
      <section
        className={`rounded-md border p-4 shadow-sm ${
          decisionCorrect
            ? "border-emerald-300 bg-emerald-50"
            : "border-amber-300 bg-amber-50"
        }`}
      >
        <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-600">
          Your decision
        </h2>
        <p className="mt-2 text-base font-medium text-slate-900">
          {DECISION_LABEL[decision] ?? decision}
          {decision === "modify" && loaded.attempt.modificationText && (
            <>: <span className="font-normal">{loaded.attempt.modificationText}</span></>
          )}
        </p>
        <p className="mt-1 text-sm text-slate-700">
          {decisionCorrect ? "Matches the expert action." : "Does not match the expert action."}
        </p>
        {scoreReason && (
          <p className="mt-1 text-xs text-slate-600">
            {SCORE_REASON_LABEL[scoreReason] ?? scoreReason}
          </p>
        )}
        <p className="mt-2 text-xs uppercase tracking-wide text-slate-500">
          Expert action: {DECISION_LABEL[authored.correct_action] ?? authored.correct_action}
        </p>
      </section>

      {/* Planted error */}
      <section className="rounded-md border border-slate-200 bg-white p-4 shadow-sm">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">
          Planted error
        </h2>
        <p className="mt-2 text-sm text-slate-800">
          <span className="font-medium">
            {ERROR_TYPE_LABELS[authored.error_type] ?? authored.error_type}
          </span>{" "}
          <span className="text-slate-500">({authored.error_type})</span>
        </p>
        <div className="mt-3">
          <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Key cue
          </div>
          <p className="mt-1 text-sm text-slate-800">{authored.key_cue}</p>
        </div>
        {keyCueItems.length > 0 && (
          <div className="mt-3 rounded-md border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700">
            {openedAllKeyCues ? (
              <>You opened every key-cue data item during the attempt.</>
            ) : openedAnyKeyCue ? (
              <>
                You opened {keyCueItems.filter((h) => openedLabels.has(h.label)).length} of{" "}
                {keyCueItems.length} key-cue data items.
              </>
            ) : (
              <>You did not open the key-cue data items during the attempt.</>
            )}
          </div>
        )}
      </section>

      {/* Expert rationale */}
      <section className="rounded-md border border-slate-200 bg-white p-4 shadow-sm">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">
          Expert rationale
        </h2>
        <p className="mt-2 whitespace-pre-wrap text-sm text-slate-800">
          {authored.expert_rationale}
        </p>
      </section>

      {/* Rubric + LLM feedback */}
      <section className="rounded-md border border-slate-200 bg-white p-4 shadow-sm">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">
          Justification feedback
        </h2>
        {feedback ? (
          <>
            <p className="mt-2 text-sm text-slate-800">{feedback.comment}</p>
            <div className="mt-3 flex items-baseline justify-between">
              <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Rubric
              </span>
              <span className="text-xs text-slate-600">
                Score {feedback.total_awarded} / {feedback.total_possible}
              </span>
            </div>
            <ul className="mt-2 flex flex-col gap-2">
              {feedback.scores.map((s) => (
                <li
                  key={s.criterion}
                  className="rounded-md border border-slate-200 bg-slate-50 p-3 text-sm"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-slate-800">{s.criterion}</span>
                    <span className="text-xs text-slate-600">
                      {s.awarded} / {s.max_points}
                    </span>
                  </div>
                  {s.comment && (
                    <p className="mt-1 text-xs text-slate-600">{s.comment}</p>
                  )}
                </li>
              ))}
            </ul>
          </>
        ) : (
          <p className="mt-2 text-sm text-slate-600">
            Feedback is unavailable
            {feedbackStatus === "invalid_json" && " (the grading response was malformed)"}
            {feedbackStatus === "llm_error" && " (the grading service was unreachable)"}
            . Your submission was recorded.
          </p>
        )}
      </section>

      <div className="rounded-md border border-dashed border-slate-300 bg-white p-3 text-xs text-slate-500">
        Fictional cases for education only.
      </div>

      <Link
        href="/student"
        className="self-start rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-100"
      >
        Back to cases
      </Link>
    </main>
  );
}
