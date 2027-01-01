import Link from "next/link";
import { notFound } from "next/navigation";

import {
  assembleDraftForCase,
  loadScribeCaseByIdOrSlug,
} from "@/lib/scribe/server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Faculty detail page for one Scribe Check case. Shows the authored inputs
 * (gold note, transcript), the deterministically assembled AI draft, and the
 * planted-errors table with teaching points. No student-view toggle yet —
 * this is the authoring/review surface.
 */
export default async function FacultyScribeCasePage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const c = await loadScribeCaseByIdOrSlug(slug);
  if (!c) notFound();

  const assembled = assembleDraftForCase(c);
  const criticalCount = c.plantedErrors.filter((e) => e.severity === "critical").length;

  return (
    <main className="page page-xl space-y-8">
      <header className="page-header">
        <div>
          <h1 className="page-title">{c.title}</h1>
          <p className="page-subtitle">
            <span className="font-mono">{c.slug}</span> · {c.noteType.replace(/_/g, " ")}
            {c.cleanNote ? " · clean-note control" : ""}
          </p>
          <p className="mt-2 max-w-3xl text-sm text-ink-700">{c.patientBrief}</p>
        </div>
        <div className="flex gap-2">
          <Link
            href={`/faculty/scribe/${encodeURIComponent(c.slug)}/edit`}
            className="btn btn-outline btn-sm"
          >
            Edit
          </Link>
          <Link
            href="/faculty/scribe"
            className="btn btn-outline btn-sm"
          >
            ← All Scribe cases
          </Link>
        </div>
      </header>

      <section className="grid gap-2 rounded-lg border border-ink-200 bg-white p-4 text-sm">
        <div><strong>Setting:</strong> {c.setting}</div>
        <div><strong>Student role:</strong> {c.studentRole}</div>
        <div><strong>Programs:</strong> {c.programs.join(", ")}</div>
        <div><strong>Review status:</strong> {c.reviewStatus}</div>
        <div><strong>Taxonomy version:</strong> {c.taxonomyVersion}</div>
        {c.clinicalReviewer ? (
          <div><strong>Clinical reviewer:</strong> {c.clinicalReviewer}</div>
        ) : (
          <div className="text-amber-700">
            Not yet clinician-signed. Cases remain <code>draft</code> until a clinical
            reviewer signs off.
          </div>
        )}
      </section>

      <section className="grid gap-4 md:grid-cols-2">
        <div className="rounded-lg border border-ink-200 bg-white p-4">
          <h2 className="mb-2 text-sm font-semibold text-ink-700">Transcript</h2>
          <ol className="space-y-1 text-xs">
            {c.transcript.map((t) => (
              <li key={t.line} className="flex gap-3">
                <span className="w-6 shrink-0 text-right font-mono text-ink-400">
                  {t.line}
                </span>
                <span className="w-16 shrink-0 font-medium text-ink-700">
                  {t.speaker}
                </span>
                <span className="text-ink-900">{t.text}</span>
              </li>
            ))}
          </ol>
        </div>
        <div className="rounded-lg border border-ink-200 bg-white p-4">
          <h2 className="mb-2 text-sm font-semibold text-ink-700">
            AI-drafted note (student view)
          </h2>
          <pre className="whitespace-pre-wrap text-xs text-ink-900">
            {assembled.draftText}
          </pre>
        </div>
      </section>

      <section className="rounded-lg border border-ink-200 bg-white p-4">
        <h2 className="mb-2 text-sm font-semibold text-ink-700">
          Planted errors ({c.plantedErrors.length}
          {criticalCount > 0 ? ` — ${criticalCount} critical` : ""})
        </h2>
        {c.plantedErrors.length === 0 ? (
          <p className="text-sm text-ink-600">
            This is a clean-note control. Students should be able to sign with zero
            flags and score correctly (AC2).
          </p>
        ) : (
          <table className="w-full text-left text-xs">
            <thead className="bg-ink-50 text-xs uppercase text-ink-500">
              <tr>
                <th className="px-2 py-2 font-semibold">id</th>
                <th className="px-2 py-2 font-semibold">code / subtype</th>
                <th className="px-2 py-2 font-semibold">severity</th>
                <th className="px-2 py-2 font-semibold">gold → error</th>
                <th className="px-2 py-2 font-semibold">transcript lines</th>
                <th className="px-2 py-2 font-semibold">teaching point</th>
              </tr>
            </thead>
            <tbody>
              {c.plantedErrors.map((e) => (
                <tr key={e.id} className="border-t border-ink-100 align-top">
                  <td className="px-2 py-2 font-mono">{e.id}</td>
                  <td className="px-2 py-2">
                    <div className="font-semibold">{e.code}</div>
                    <div className="text-ink-600">{e.subtype}</div>
                  </td>
                  <td className="px-2 py-2 capitalize">{e.severity}</td>
                  <td className="px-2 py-2">
                    <div className="text-emerald-800">
                      {e.gold_text ? `"${e.gold_text}"` : <em>(none)</em>}
                    </div>
                    <div className="text-red-700">
                      {e.error_text ? `"${e.error_text}"` : <em>(omitted)</em>}
                    </div>
                  </td>
                  <td className="px-2 py-2">{e.transcript_lines.join(", ")}</td>
                  <td className="px-2 py-2 max-w-md">{e.teaching_point}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </main>
  );
}
