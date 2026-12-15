import Link from "next/link";
import { asc } from "drizzle-orm";

import { db } from "@/db/client";
import { cases } from "@/db/schema/cases";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export default async function FacultyCasesIndexPage() {
  const rows = await db()
    .select({
      slug: cases.slug,
      title: cases.title,
      difficulty: cases.difficulty,
      reviewStatus: cases.reviewStatus,
      clinicalReviewer: cases.clinicalReviewer,
      updatedAt: cases.updatedAt,
    })
    .from(cases)
    .orderBy(asc(cases.slug));

  return (
    <main className="page page-xl">
      <header className="page-header">
        <div>
          <h1 className="page-title">Cases</h1>
          <p className="page-subtitle">
            Author and preview cases. Published cases can be assigned to students.
          </p>
        </div>
        <Link href="/faculty/cases/new" className="btn btn-primary btn-sm">
          + New case
        </Link>
      </header>

      {rows.length === 0 ? (
        <div className="card-dashed text-center">
          No cases yet.{" "}
          <Link
            href="/faculty/cases/new"
            className="font-medium text-brand-700 hover:text-brand-800"
          >
            Author your first case
          </Link>
          .
        </div>
      ) : (
        <div className="overflow-hidden rounded-lg border border-ink-200 bg-white shadow-card">
          <table className="w-full text-left text-sm">
            <thead className="bg-ink-50 text-xs uppercase tracking-wide text-ink-500">
              <tr>
                <th className="px-4 py-3 font-semibold">Case id</th>
                <th className="px-4 py-3 font-semibold">Title</th>
                <th className="px-4 py-3 font-semibold">Difficulty</th>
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
                      href={`/faculty/cases/${encodeURIComponent(row.slug)}`}
                      className="font-medium text-brand-700 hover:text-brand-800"
                    >
                      {row.slug}
                    </Link>
                  </td>
                  <td className="px-4 py-3 text-ink-900">{row.title}</td>
                  <td className="px-4 py-3 text-xs capitalize text-ink-600">
                    {row.difficulty}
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
  const cls =
    status === "published"
      ? "badge-success"
      : status === "reviewed"
        ? "badge-info"
        : "badge-neutral";
  return <span className={cls}>{status}</span>;
}
