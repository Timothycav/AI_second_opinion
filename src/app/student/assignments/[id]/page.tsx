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
    <main className="mx-auto flex min-h-[calc(100vh-40px)] max-w-2xl flex-col gap-4 p-4 sm:p-8">
      <header className="flex items-center justify-between">
        <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">
          Cases in this set
        </h1>
        <Link
          href="/student"
          className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-100"
        >
          ← Home
        </Link>
      </header>

      <ul className="flex flex-col gap-2">
        {items.map((c) => (
          <li
            key={c.caseId}
            className="rounded-md border border-slate-200 bg-white p-4 shadow-sm"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-medium text-slate-900">{c.title}</h2>
                <p className="mt-1 text-xs uppercase tracking-wide text-slate-500">
                  {c.difficulty} · {c.programs.join(", ")}
                </p>
              </div>
              <form action="/student/attempts/start" method="post">
                <input type="hidden" name="case_id" value={c.slug} />
                <button
                  type="submit"
                  className="rounded-md bg-slate-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-800"
                >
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
