import Link from "next/link";
import { notFound } from "next/navigation";

import { listCasesForStudentAssignment } from "@/lib/courses/server";
import { requireSession } from "@/lib/server/auth/session";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export default async function StudentAssignmentPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await requireSession("student");
  const { id } = await params;

  const items = await listCasesForStudentAssignment({
    studentUserId: session.uid,
    assignmentId: id,
  });
  if (items.length === 0) notFound();

  return (
    <main className="page page-md">
      <header className="page-header">
        <div>
          <h1 className="page-title">Cases in this set</h1>
          <p className="page-subtitle">
            Select a case to begin. Each attempt is recorded automatically.
          </p>
        </div>
        <Link href="/student" className="btn btn-secondary btn-sm">
          ← Home
        </Link>
      </header>

      <ul className="flex flex-col gap-3">
        {items.map((c) => (
          <li key={c.caseId} className="card">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-ink-900">{c.title}</h2>
                <p className="mt-1 text-xs uppercase tracking-wide text-ink-500">
                  {c.difficulty} · {c.programs.join(", ")}
                </p>
              </div>
              <form action="/student/attempts/start" method="post">
                <input type="hidden" name="case_id" value={c.slug} />
                <button type="submit" className="btn btn-primary btn-sm">
                  Start
                </button>
              </form>
            </div>
          </li>
        ))}
      </ul>
    </main>
  );
}
