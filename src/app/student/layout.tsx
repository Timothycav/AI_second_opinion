import Link from "next/link";
import { eq } from "drizzle-orm";

import { db } from "@/db/client";
import { enrollments } from "@/db/schema";
import { requireSession } from "@/lib/server/auth/session";
import { pendingConsentCourses } from "@/lib/research/consent";
import { AppBar } from "@/app/_components/AppBar";

export const dynamic = "force-dynamic";

export default async function StudentLayout({ children }: { children: React.ReactNode }) {
  const session = await requireSession("student");

  // Pending research-consent decisions drive the top banner. Query minimally
  // so this layout doesn't become the slow path on every page.
  const enrolled = await db()
    .select({ courseId: enrollments.courseId })
    .from(enrollments)
    .where(eq(enrollments.studentUserId, session.uid));
  const pending = await pendingConsentCourses({
    userId: session.uid,
    enrolledCourseIds: enrolled.map((e) => e.courseId),
  });

  return (
    <>
      <AppBar
        role="student"
        active="/student"
        nav={[
          { href: "/student", label: "My cases" },
          { href: "/student/settings", label: "Settings" },
        ]}
      />
      {pending.length > 0 ? (
        <div className="bg-indigo-50 px-6 py-3 text-sm text-indigo-900">
          <span className="font-semibold">Action needed:</span> please record
          your research consent for{" "}
          {pending.map((p, i) => (
            <span key={p.courseId}>
              <Link
                href={`/student/research-consent?course=${p.courseId}`}
                className="underline"
              >
                {p.courseName}
              </Link>
              {i < pending.length - 1 ? ", " : ""}
            </span>
          ))}
          .
        </div>
      ) : null}
      {children}
    </>
  );
}
