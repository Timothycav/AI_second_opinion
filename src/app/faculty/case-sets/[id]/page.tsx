import Link from "next/link";
import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";

import { db } from "@/db/client";
import { caseSets } from "@/db/schema";
import { listCasesInSet } from "@/lib/courses/server";
import { formatPercent } from "@/lib/courses/none-fraction";
import { requireSession } from "@/lib/server/auth/session";
import { taxonomyLabel } from "@/lib/taxonomy/labels";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export default async function CaseSetDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await requireSession("faculty");
  const { id } = await params;

  const rows = await db()
    .select()
    .from(caseSets)
    .where(eq(caseSets.id, id))
    .limit(1);
  const set = rows[0];
  if (!set || set.facultyUserId !== session.uid) notFound();

  const items = await listCasesInSet(set.id);
  const inRange = set.noneFractionBp >= 2500 && set.noneFractionBp <= 3000;

  return (
    <main className="mx-auto flex min-h-[calc(100vh-40px)] max-w-4xl flex-col gap-6 p-8">
      <header className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{set.name}</h1>
          <p className="text-sm text-slate-600">
            {items.length} case{items.length === 1 ? "" : "s"} · created{" "}
            {set.createdAt.toISOString().slice(0, 10)}
          </p>
        </div>
        <Link
          href="/faculty/case-sets"
          className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-100"
        >
          ← All sets
        </Link>
      </header>

      <section className="rounded-md border border-slate-200 bg-white p-4">
        <span
          className={`rounded px-2 py-0.5 text-xs font-medium ${
            inRange ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800"
          }`}
        >
          {formatPercent(set.noneFractionBp)} NONE
        </span>
        {set.studyLabel ? (
          <span className="ml-2 rounded bg-indigo-100 px-2 py-0.5 text-xs font-medium text-indigo-800">
            Study: {set.studyLabel.replace("_", "-")}
          </span>
        ) : null}
        <p className="mt-2 text-xs text-slate-600">
          NONE-case fraction is a snapshot taken when the set was created.
        </p>
      </section>

      <section className="rounded-md border border-slate-200 bg-white">
        <header className="border-b border-slate-100 px-4 py-2 text-sm font-semibold text-slate-900">
          Cases
        </header>
        <ul className="divide-y divide-slate-100">
          {items.map((c) => (
            <li key={c.caseId} className="flex items-center justify-between gap-3 px-4 py-2">
              <div>
                <div className="text-sm text-slate-900">{c.title}</div>
                <div className="text-xs text-slate-500">
                  <span className="font-mono">{c.slug}</span> · {c.difficulty}
                </div>
              </div>
              <span
                title={taxonomyLabel(c.errorType)}
                className={`rounded px-2 py-0.5 text-xs font-medium ${
                  c.errorType === "NONE"
                    ? "bg-emerald-100 text-emerald-800"
                    : "bg-slate-100 text-slate-700"
                }`}
              >
                {c.errorType}: {taxonomyLabel(c.errorType)}
              </span>
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
