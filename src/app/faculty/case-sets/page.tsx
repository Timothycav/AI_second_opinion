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
    <main className="page page-lg">
      <header className="page-header">
        <div>
          <h1 className="page-title">Case sets</h1>
          <p className="page-subtitle">
            A case set is a collection of published cases. Target ~25–30% NONE
            cases so students can&apos;t default to always flagging an error.
          </p>
        </div>
        <Link href="/faculty/case-sets/new" className="btn btn-primary btn-sm">
          + New case set
        </Link>
      </header>

      {sets.length === 0 ? (
        <p className="card-dashed">
          No case sets yet.{" "}
          <Link
            href="/faculty/case-sets/new"
            className="font-medium text-brand-700 hover:text-brand-800"
          >
            Create your first set
          </Link>
          .
        </p>
      ) : (
        <ul className="flex flex-col gap-3">
          {sets.map((s) => (
            <li key={s.id} className="card">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <Link
                    href={`/faculty/case-sets/${s.id}`}
                    className="text-base font-semibold text-ink-900 hover:text-brand-700"
                  >
                    {s.name}
                  </Link>
                  <p className="mt-1 text-xs text-ink-500">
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
  return (
    <span className={inRange ? "badge-success" : "badge-warn"}>
      {formatPercent(fractionBp)} NONE
    </span>
  );
}
