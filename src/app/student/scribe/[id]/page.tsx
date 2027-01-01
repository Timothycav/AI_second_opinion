import { notFound, redirect } from "next/navigation";

import { requireSession } from "@/lib/server/auth/session";
import {
  assembleDraftForCase,
  listFlags,
  loadAttempt,
  toStudentProjection,
} from "@/lib/scribe/server";

import { ScribeFlow } from "./ScribeFlow";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * /student/scribe/[id] — end-to-end Scribe Check flow.
 *
 * Server component loads the attempt + case and hands a role-scoped projection
 * down to the client. Gold note + planted errors + teaching points are stripped
 * here — they only appear after sign on the debrief page.
 */
export default async function ScribeAttemptPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await requireSession("student");
  const { id } = await params;

  const loaded = await loadAttempt({ attemptId: id, userId: session.uid });
  if (!loaded) notFound();

  if (loaded.attempt.signed) {
    redirect(`/student/scribe/${loaded.attempt.id}/debrief`);
  }

  const student = toStudentProjection(loaded.case);
  const { draftText } = assembleDraftForCase(loaded.case);
  const flags = await listFlags(id);

  return (
    <ScribeFlow
      attemptId={loaded.attempt.id}
      studentCase={student}
      draftText={draftText}
      initialFlags={flags}
    />
  );
}
