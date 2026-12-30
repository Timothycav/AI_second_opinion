import { and, desc, eq } from "drizzle-orm";

import { db } from "@/db/client";
import { courses, enrollments, researchConsents } from "@/db/schema";
import { requireSession } from "@/lib/server/auth/session";

import { ConsentToggle } from "./consent-toggle";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export default async function StudentSettingsPage() {
  const session = await requireSession("student");
  const database = db();

  // Research-enabled courses the student is enrolled in, with their latest
  // consent decision (if any).
  const rows = await database
    .select({
      courseId: courses.id,
      courseName: courses.name,
      termLabel: courses.termLabel,
      program: courses.program,
      researchEnabled: courses.researchEnabled,
    })
    .from(enrollments)
    .innerJoin(courses, eq(courses.id, enrollments.courseId))
    .where(
      and(
        eq(enrollments.studentUserId, session.uid),
        eq(courses.researchEnabled, true),
      ),
    );

  const latestByCourse = new Map<string, { consented: boolean; decidedAt: Date }>();
  if (rows.length > 0) {
    const consents = await database
      .select()
      .from(researchConsents)
      .where(eq(researchConsents.userId, session.uid))
      .orderBy(desc(researchConsents.createdAt));
    for (const c of consents) {
      if (latestByCourse.has(c.courseId)) continue;
      latestByCourse.set(c.courseId, {
        consented: c.consented,
        decidedAt: c.createdAt,
      });
    }
  }

  return (
    <main className="page page-md">
      <header className="page-header">
        <h1 className="page-title">Settings</h1>
        <p className="page-subtitle">
          Manage your research study consent. Your course access doesn&apos;t
          change — only whether your de-identified data is included in
          research analyses.
        </p>
      </header>

      {rows.length === 0 ? (
        <section className="card-dashed">
          <p className="text-sm text-slate-600">
            You&apos;re not enrolled in any research-enabled courses right now.
          </p>
        </section>
      ) : (
        <section className="flex flex-col gap-3">
          {rows.map((r) => {
            const current = latestByCourse.get(r.courseId);
            return (
              <article key={r.courseId} className="card">
                <div className="flex flex-col gap-1">
                  <h2 className="text-base font-semibold text-slate-900">
                    {r.courseName}
                  </h2>
                  <p className="text-xs text-slate-500">
                    {r.program ?? ""} {r.termLabel ?? ""}
                  </p>
                </div>
                <ConsentToggle
                  courseId={r.courseId}
                  initialConsented={current?.consented ?? null}
                  initialDecidedAt={current?.decidedAt?.toISOString() ?? null}
                />
              </article>
            );
          })}
        </section>
      )}
    </main>
  );
}
