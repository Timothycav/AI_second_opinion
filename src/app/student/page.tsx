import { asc, eq } from "drizzle-orm";

import { db } from "@/db/client";
import { cases } from "@/db/schema";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Student home. Lists every published case the student can attempt.
 *
 * Course/assignment-set filtering lands in AIS-5. Until then every published
 * case is visible to every student — fine for the single-course MVP.
 */
export default async function StudentHomePage() {
  const rows = await db()
    .select({
      slug: cases.slug,
      title: cases.title,
      difficulty: cases.difficulty,
      programs: cases.programs,
    })
    .from(cases)
    .where(eq(cases.reviewStatus, "published"))
    .orderBy(asc(cases.slug));

  return (
    <main className="mx-auto flex min-h-[calc(100vh-40px)] max-w-2xl flex-col gap-4 p-4 sm:p-8">
      <header className="flex items-center justify-between">
        <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">Your cases</h1>
        <form action="/api/auth/logout" method="post">
          <button
            type="submit"
            className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-100"
          >
            Sign out
          </button>
        </form>
      </header>

      {rows.length === 0 ? (
        <p className="rounded-md border border-slate-200 bg-white p-4 text-sm text-slate-600">
          No cases are published yet. Your instructor will publish a set when it is ready.
        </p>
      ) : (
        <ul className="flex flex-col gap-3">
          {rows.map((c) => (
            <li
              key={c.slug}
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
      )}
    </main>
  );
}
