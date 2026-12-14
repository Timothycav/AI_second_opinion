import Link from "next/link";

import { requireSession } from "@/lib/server/auth/session";
import { listCaseSetsForFaculty } from "@/lib/courses/server";
import { formatPercent } from "@/lib/courses/none-fraction";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export default async function FacultyCaseSetsPage() {
  const session = await requireSession("faculty");
  const sets = await listCaseSetsForFaculty(session.uid);

  return (
    <main className="mx-auto flex min-h-[calc(100vh-40px)] max-w-4xl flex-col gap-6 p-8">
      <header className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Case sets</h1>
          <p className="text-sm text-slate-600">
            A case set is a collection of published cases. Target ~25–30% NONE
            cases so students can&apos;t default to always flagging an error.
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
            href="/faculty/case-sets/new"
            className="rounded-md bg-slate-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-800"
          >
            + New case set
          </Link>
        </div>
      </header>

      {sets.length === 0 ? (
        <p className="rounded-md border border-dashed border-slate-300 bg-white p-4 text-sm text-slate-600">
          No case sets yet.{" "}
          <Link href="/faculty/case-sets/new" className="font-medium text-slate-900 underline">
            Create your first set
          </Link>
          .
        </p>
      ) : (
        <ul className="flex flex-col gap-3">
          {sets.map((s) => (
            <li
              key={s.id}
              className="rounded-md border border-slate-200 bg-white p-4 shadow-sm"
            >
              <div className="flex items-center justify-between gap-3">
                <div>
                  <Link
                    href={`/faculty/case-sets/${s.id}`}
                    className="text-base font-medium text-slate-900 underline"
                  >
                    {s.name}
                  </Link>
                  <p className="mt-1 text-xs text-slate-500">
                    {s.caseCount} case{s.caseCount === 1 ? "" : "s"} · created{" "}
                    {s.createdAt.toISOString().slice(0, 10)}
                  </p>
                </div>
                <NoneBadge fractionBp={s.noneFractionBp} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}

function NoneBadge({ fractionBp }: { fractionBp: number }) {
  const inRange = fractionBp >= 2500 && fractionBp <= 3000;
  const tone = inRange
    ? "bg-emerald-100 text-emerald-800"
    : "bg-amber-100 text-amber-800";
  return (
    <span className={`rounded px-2 py-0.5 text-xs font-medium ${tone}`}>
      {formatPercent(fractionBp)} NONE
    </span>
  );
}
