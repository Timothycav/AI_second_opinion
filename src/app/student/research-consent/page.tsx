import { eq } from "drizzle-orm";
import Link from "next/link";
import { redirect } from "next/navigation";

import { db } from "@/db/client";
import { courses, enrollments } from "@/db/schema";
import { STUDENT_HOME_PATH } from "@/lib/server/auth/constants";
import { DEFAULT_CONSENT_TEXT, latestConsent } from "@/lib/research/consent";
import { requireSession } from "@/lib/server/auth/session";

import { ConsentForm } from "./consent-form";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * One-time consent screen for a research-enabled course. Entered from
 * /join/[code] when the student first enrolls in such a course.
 */
export default async function ResearchConsentPage({
  searchParams,
}: {
  searchParams: Promise<{ course?: string }>;
}) {
  const session = await requireSession("student");
  const { course: courseId } = await searchParams;
  if (!courseId) redirect(STUDENT_HOME_PATH);

  const database = db();
  // Verify enrollment and research_enabled.
  const [course] = await database
    .select({
      id: courses.id,
      name: courses.name,
      researchEnabled: courses.researchEnabled,
      consentText: courses.consentText,
      termLabel: courses.termLabel,
      program: courses.program,
      irbProtocolNumber: courses.irbProtocolNumber,
    })
    .from(courses)
    .innerJoin(enrollments, eq(enrollments.courseId, courses.id))
    .where(eq(courses.id, courseId))
    .limit(1);
  if (!course || !course.researchEnabled) {
    redirect(STUDENT_HOME_PATH);
  }
  const alreadyDecided = await latestConsent({ userId: session.uid, courseId });
  if (alreadyDecided) {
    redirect(`${STUDENT_HOME_PATH}?joined=${courseId}`);
  }

  const bodyText = course.consentText?.trim() || DEFAULT_CONSENT_TEXT;
  return (
    <main className="page page-md min-h-[calc(100vh-40px)] justify-center">
      <div className="card">
        <h1 className="page-title">Research consent — {course.name}</h1>
        <p className="mt-2 text-sm text-slate-600">
          {course.program ? `${course.program} · ` : ""}
          {course.termLabel ?? ""}
          {course.irbProtocolNumber ? ` · IRB ${course.irbProtocolNumber}` : ""}
        </p>
        <div className="mt-4 whitespace-pre-wrap rounded-md border border-slate-200 bg-slate-50 p-4 text-sm leading-6 text-slate-800">
          {bodyText}
        </div>

        <ConsentForm courseId={course.id} />

        <p className="mt-4 text-xs text-slate-500">
          You can change your decision later from{" "}
          <Link href="/student/settings" className="underline">
            Settings
          </Link>
          .
        </p>
      </div>
    </main>
  );
}
