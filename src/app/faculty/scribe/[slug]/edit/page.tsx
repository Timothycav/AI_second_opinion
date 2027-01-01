import Link from "next/link";
import { notFound } from "next/navigation";

import { requireSession } from "@/lib/server/auth/session";
import { loadScribeCaseByIdOrSlug } from "@/lib/scribe/server";
import type { ScribeTranscriptTurn } from "@/lib/scribe/schema";

import { ScribeEditor, type ScribeDraftInitial } from "../../scribe-editor";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export default async function EditScribeCasePage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  await requireSession("faculty");
  const { slug } = await params;
  const c = await loadScribeCaseByIdOrSlug(slug);
  if (!c) notFound();

  const initial: ScribeDraftInitial = {
    id: c.id,
    slug: c.slug,
    title: c.title,
    programs: c.programs,
    note_type: c.noteType as ScribeDraftInitial["note_type"],
    student_role: c.studentRole,
    setting: c.setting,
    patient_brief: c.patientBrief,
    transcript: c.transcript as ScribeTranscriptTurn[],
    gold_note: c.goldNote,
    planted_errors: c.plantedErrors,
    clean_note: c.cleanNote,
    taxonomy_version: c.taxonomyVersion,
    author: c.author,
    clinical_reviewer: c.clinicalReviewer,
    review_status: c.reviewStatus,
  };

  return (
    <main className="mx-auto flex min-h-[calc(100vh-40px)] max-w-4xl flex-col gap-4 p-8">
      <header className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{c.title}</h1>
          <p className="font-mono text-xs text-slate-500">{c.slug}</p>
        </div>
        <div className="flex gap-2">
          <Link
            href={`/faculty/scribe/${encodeURIComponent(c.slug)}`}
            className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-100"
          >
            View
          </Link>
          <Link
            href="/faculty/scribe"
            className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-100"
          >
            ← All Scribe cases
          </Link>
        </div>
      </header>
      <ScribeEditor mode="edit" initial={initial} />
    </main>
  );
}
