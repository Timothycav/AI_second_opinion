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
    <main className="mx-auto flex min-h-[calc(100vh-40px)] max-w-5xl flex-col gap-6 p-8">
      <header className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Cases</h1>
          <p className="text-sm text-slate-600">
            Author and preview cases. Published cases can be assigned to students.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link
            href="/faculty"
            className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-100"
          >
            ← Faculty home
          </Link>
          <Link
            href="/faculty/cases/new"
            className="rounded-md bg-slate-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-800"
          >
            + New case
          </Link>
        </div>
      </header>

      {rows.length === 0 ? (
        <div className="rounded-md border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-600">
          No cases yet.{" "}
          <Link href="/faculty/cases/new" className="font-medium text-slate-900 underline">
            Author your first case
          </Link>
          .
        </div>
      ) : (
        <div className="overflow-hidden rounded-md border border-slate-200 bg-white">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-2">Case id</th>
                <th className="px-4 py-2">Title</th>
                <th className="px-4 py-2">Difficulty</th>
                <th className="px-4 py-2">Status</th>
                <th className="px-4 py-2">Reviewer</th>
                <th className="px-4 py-2">Updated</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.slug} className="border-t border-slate-100">
                  <td className="px-4 py-2 font-mono text-xs">
                    <Link
                      href={`/faculty/cases/${encodeURIComponent(row.slug)}`}
                      className="text-slate-900 underline"
                    >
                      {row.slug}
                    </Link>
                  </td>
                  <td className="px-4 py-2">{row.title}</td>
                  <td className="px-4 py-2 text-xs text-slate-600">{row.difficulty}</td>
                  <td className="px-4 py-2">
                    <StatusBadge status={row.reviewStatus} />
                  </td>
                  <td className="px-4 py-2 text-xs text-slate-600">
                    {row.clinicalReviewer ?? <span className="italic text-slate-400">—</span>}
                  </td>
                  <td className="px-4 py-2 text-xs text-slate-500">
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
  const classes =
    status === "published"
      ? "bg-emerald-100 text-emerald-800"
      : status === "reviewed"
        ? "bg-sky-100 text-sky-800"
        : "bg-slate-100 text-slate-700";
  return <span className={`rounded px-2 py-0.5 text-xs ${classes}`}>{status}</span>;
}
