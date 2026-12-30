import { and, desc, eq, inArray, sql } from "drizzle-orm";

import { db } from "@/db/client";
import { courses, enrollments, researchConsents } from "@/db/schema";
import { requireResearcherSession } from "@/lib/server/auth/session";

import { CourseExportButton } from "./export-button";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export default async function FacultyResearchPage() {
  const session = await requireResearcherSession();
  const database = db();

  const myCourses = await database
    .select({
      id: courses.id,
      name: courses.name,
      termLabel: courses.termLabel,
      program: courses.program,
      level: courses.level,
      irbProtocolNumber: courses.irbProtocolNumber,
      researchEnabled: courses.researchEnabled,
      createdAt: courses.createdAt,
      enrolled: sql<number>`(
        SELECT COUNT(*)::int FROM ${enrollments}
        WHERE ${enrollments.courseId} = ${courses.id}
      )`,
    })
    .from(courses)
    .where(
      and(eq(courses.facultyUserId, session.uid), eq(courses.researchEnabled, true)),
    )
    .orderBy(desc(courses.createdAt));

  // One consent latest-per-user roll-up across all research-enabled courses.
  const consentCounts = new Map<string, { consented: number; declined: number }>();
  if (myCourses.length > 0) {
    const consents = await database
      .select()
      .from(researchConsents)
      .where(
        inArray(
          researchConsents.courseId,
          myCourses.map((c) => c.id),
        ),
      )
      .orderBy(desc(researchConsents.createdAt));
    const latestByKey = new Map<string, boolean>();
    for (const c of consents) {
      const key = `${c.courseId}:${c.userId}`;
      if (latestByKey.has(key)) continue;
      latestByKey.set(key, c.consented);
    }
    for (const [key, consented] of latestByKey.entries()) {
      const [courseId] = key.split(":");
      const current = consentCounts.get(courseId!) ?? { consented: 0, declined: 0 };
      if (consented) current.consented++;
      else current.declined++;
      consentCounts.set(courseId!, current);
    }
  }

  return (
    <main className="page page-lg">
      <header className="page-header">
        <h1 className="page-title">Research</h1>
        <p className="page-subtitle">
          Export de-identified attempt data for your research-enabled courses.
          Only consented students are included; names, emails, and login
          identifiers are never exported.
        </p>
      </header>

      {myCourses.length === 0 ? (
        <section className="card-dashed">
          <p className="text-sm text-slate-600">
            You don&apos;t have any research-enabled courses yet. When you
            create a new course, check the &ldquo;Enable research export&rdquo;
            box to opt in.
          </p>
        </section>
      ) : (
        <section className="flex flex-col gap-3">
          {myCourses.map((c) => {
            const counts = consentCounts.get(c.id) ?? { consented: 0, declined: 0 };
            return (
              <article key={c.id} className="card">
                <header className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="text-base font-semibold text-slate-900">
                      {c.name}
                    </h2>
                    <p className="mt-1 text-xs text-slate-500">
                      {c.program ? `${c.program} · ` : ""}
                      {c.level ? `${c.level} · ` : ""}
                      {c.termLabel ? `${c.termLabel} · ` : ""}
                      {c.irbProtocolNumber ? `IRB ${c.irbProtocolNumber}` : ""}
                    </p>
                    <p className="mt-2 text-sm text-slate-700">
                      {c.enrolled} enrolled · {counts.consented} consented ·{" "}
                      {counts.declined} declined
                    </p>
                  </div>
                  <CourseExportButton courseId={c.id} consentedCount={counts.consented} />
                </header>
              </article>
            );
          })}
        </section>
      )}
    </main>
  );
}
