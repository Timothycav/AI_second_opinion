import Link from "next/link";
import { asc } from "drizzle-orm";

import { db } from "@/db/client";
import { scribeCases } from "@/db/schema";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Faculty index of Scribe Check cases. One row per authored scribe case,
 * sortable by slug. "Clean note" badge distinguishes control cases.
 */
export default async function FacultyScribeIndexPage() {
  const rows = await db()
    .select({
      slug: scribeCases.slug,
      title: scribeCases.title,
      noteType: scribeCases.noteType,
      cleanNote: scribeCases.cleanNote,
      reviewStatus: scribeCases.reviewStatus,
      clinicalReviewer: scribeCases.clinicalReviewer,
      updatedAt: scribeCases.updatedAt,
    })
    .from(scribeCases)
    .orderBy(asc(scribeCases.slug));

  return (
    <main className="page page-xl">
      <header className="page-header">
        <div>
          <h1 className="page-title">Scribe Check cases</h1>
          <p className="page-subtitle">
            Students review an AI-drafted note against the encounter transcript
            before signing. Published cases can be assigned to students.
          </p>
        </div>
        <Link
          href="/faculty/scribe/new"
          className="btn btn-primary btn-sm"
        >
          + New Scribe case
        </Link>
      </header>

      {rows.length === 0 ? (
        <div className="card-dashed text-center">
          No Scribe Check cases yet. Seed via{" "}
          <code className="font-mono text-xs">
            scripts/seed-scribe-cases.mjs
          </code>
          .
        </div>
      ) : (
        <div className="overflow-hidden rounded-lg border border-ink-200 bg-white shadow-card">
          <table className="w-full text-left text-sm">
            <thead className="bg-ink-50 text-xs uppercase tracking-wide text-ink-500">
              <tr>
                <th className="px-4 py-3 font-semibold">Case id</th>
                <th className="px-4 py-3 font-semibold">Title</th>
                <th className="px-4 py-3 font-semibold">Note type</th>
                <th className="px-4 py-3 font-semibold">Kind</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                <th className="px-4 py-3 font-semibold">Reviewer</th>
                <th className="px-4 py-3 font-semibold">Updated</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr
                  key={row.slug}
                  className="border-t border-ink-100 hover:bg-ink-50/70"
                >
                  <td className="px-4 py-3 font-mono text-xs">
                    <Link
                      href={`/faculty/scribe/${encodeURIComponent(row.slug)}`}
                      className="font-medium text-brand-700 hover:text-brand-800"
                    >
                      {row.slug}
                    </Link>
                  </td>
                  <td className="px-4 py-3 text-ink-900">{row.title}</td>
                  <td className="px-4 py-3 text-xs text-ink-600">
                    {row.noteType.replace(/_/g, " ")}
                  </td>
                  <td className="px-4 py-3">
                    {row.cleanNote === 1 ? (
                      <span className="rounded bg-green-50 px-2 py-0.5 text-xs font-medium text-green-800">
                        clean note
                      </span>
                    ) : (
                      <span className="text-xs text-ink-500">with errors</span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge status={row.reviewStatus} />
                  </td>
                  <td className="px-4 py-3 text-xs text-ink-600">
                    {row.clinicalReviewer ?? (
                      <span className="italic text-ink-400">—</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-xs text-ink-500">
                    {row.updatedAt.toISOString().slice(0, 10)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </main>
  );
}

function StatusBadge({ status }: { status: "draft" | "reviewed" | "published" }) {
  const styles: Record<typeof status, string> = {
    draft: "bg-amber-50 text-amber-800",
    reviewed: "bg-blue-50 text-blue-800",
    published: "bg-emerald-50 text-emerald-800",
  };
  return (
    <span
      className={`rounded px-2 py-0.5 text-xs font-medium capitalize ${styles[status]}`}
    >
      {status}
    </span>
  );
}
