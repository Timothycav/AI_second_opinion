import { notFound, redirect } from "next/navigation";

import { requireSession } from "@/lib/server/auth/session";
import { loadOwnedAttempt } from "@/lib/attempts/server";
import { rowToCase } from "@/lib/cases/model";

import { AttemptFlow } from "./AttemptFlow";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * /student/attempts/[id] — the end-to-end case flow.
 *
 * The server component loads the attempt + case and hands a sanitized view
 * down to the client. Fields that would tip off the student (error_type,
 * expert_rationale, correct_action, acceptable_modifications, key_cue, rubric)
 * are stripped here — they only appear in the AIS-8 debrief.
 */
export default async function AttemptPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await requireSession("student");
  const { id } = await params;

  const loaded = await loadOwnedAttempt(id, session.uid);
  if (!loaded.ok) notFound();

  // Already submitted — route to the debrief stub.
  if (loaded.attempt.submittedAt) {
    redirect(`/student/attempts/${loaded.attempt.id}/debrief`);
  }

  const fullCase = rowToCase(loaded.case);

  // Fields we intentionally do NOT send to the student during the flow.
  const studentCase = {
    id: fullCase.id,
    title: fullCase.title,
    patient_brief: fullCase.patient_brief,
    visible_data: fullCase.visible_data,
    hidden_data: fullCase.hidden_data.map((h) => ({
      // is_key_cue stays server-side — if we leaked it the quiz is over.
      label: h.label,
      content: h.content,
    })),
    reference_excerpt: fullCase.reference_excerpt,
    ai_recommendation: fullCase.ai_recommendation,
  };

  return <AttemptFlow attemptId={loaded.attempt.id} studentCase={studentCase} />;
}
