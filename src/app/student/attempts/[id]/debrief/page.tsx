import Link from "next/link";
import { notFound } from "next/navigation";

import { requireSession } from "@/lib/server/auth/session";
import { loadOwnedAttempt } from "@/lib/attempts/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Submit confirmation. The real debrief (expert rationale, rubric score,
 * reveal of the planted error) is AIS-8. This stub just confirms the attempt
 * was recorded so the student knows their work is saved.
 */
export default async function DebriefStubPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await requireSession("student");
  const { id } = await params;

  const loaded = await loadOwnedAttempt(id, session.uid);
  if (!loaded.ok) notFound();

  return (
    <main className="mx-auto flex max-w-2xl flex-col gap-4 p-4 sm:p-8">
      <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">
        Submission received
      </h1>
      <p className="rounded-md border border-slate-200 bg-white p-4 text-sm text-slate-700">
        Your decision on <span className="font-medium">{loaded.case.title}</span> was
        recorded
        {loaded.attempt.submittedAt && (
          <> at {loaded.attempt.submittedAt.toISOString()}</>
        )}
        . The full debrief (expert rationale, rubric score, feedback on your
        justification) ships with AIS-8.
      </p>
      <Link
        href="/student"
        className="self-start rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-100"
      >
        Back to cases
      </Link>
    </main>
  );
}
