import Link from "next/link";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import {
  FACULTY_HOME_PATH,
  LOGIN_PATH,
  POST_LOGIN_REDIRECT_COOKIE,
  POST_LOGIN_REDIRECT_TTL_SECONDS,
  STUDENT_HOME_PATH,
} from "@/lib/server/auth/constants";
import {
  enrollStudent,
  getCourseByJoinCode,
} from "@/lib/courses/server";
import { normalizeJoinCode } from "@/lib/courses/join-code";
import { getSession } from "@/lib/server/auth/session";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * /join/[code] is the single entry-point for invited students.
 *
 * - Not signed in → bounce to /login with a ?next=/join/<code> so the magic
 *   link lands them back here.
 * - Signed in as faculty → show "wrong account" with a sign-out link.
 * - Signed in as student → enroll (idempotent) and redirect home with a
 *   ?joined=<course-id> query so the home page can celebrate it.
 */
export default async function JoinCoursePage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  const { code: raw } = await params;
  const code = normalizeJoinCode(raw);

  const course = await getCourseByJoinCode(code);
  if (!course) return renderNotFound(raw);

  const session = await getSession();
  if (!session) {
    (await cookies()).set(POST_LOGIN_REDIRECT_COOKIE, `/join/${code}`, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: POST_LOGIN_REDIRECT_TTL_SECONDS,
    });
    redirect(LOGIN_PATH);
  }
  if (session.role !== "student") {
    return renderWrongAccount(course.name);
  }

  const { created, requiresConsent } = await enrollStudent({
    courseId: course.id,
    studentUserId: session.uid,
  });
  if (requiresConsent) {
    redirect(`/student/research-consent?course=${course.id}`);
  }
  const qs = new URLSearchParams({
    joined: course.id,
    ...(created ? { status: "new" } : { status: "existing" }),
  });
  redirect(`${STUDENT_HOME_PATH}?${qs.toString()}`);
}

function renderNotFound(code: string) {
  return (
    <main className="page page-sm min-h-[calc(100vh-40px)] justify-center">
      <div className="card">
        <h1 className="page-title">Invite not found</h1>
        <p className="hint mt-3">
          We couldn&apos;t find a course with code{" "}
          <span className="font-mono text-ink-800">{code}</span>. Double-check
          the code with your instructor.
        </p>
        <Link href={STUDENT_HOME_PATH} className="btn btn-secondary btn-sm mt-5">
          Go to your home
        </Link>
      </div>
    </main>
  );
}

function renderWrongAccount(courseName: string) {
  return (
    <main className="page page-sm min-h-[calc(100vh-40px)] justify-center">
      <div className="card">
        <h1 className="page-title">Signed in as faculty</h1>
        <p className="hint mt-3">
          You&apos;re currently signed in as a faculty account. Only student
          accounts can enroll in <strong>{courseName}</strong>. Sign out and
          use your student email to accept the invite.
        </p>
        <div className="mt-5 flex flex-wrap gap-2">
          <Link href={FACULTY_HOME_PATH} className="btn btn-secondary btn-sm">
            Back to faculty
          </Link>
          <form action="/api/auth/logout" method="post">
            <button type="submit" className="btn btn-primary btn-sm">
              Sign out
            </button>
          </form>
        </div>
      </div>
    </main>
  );
}
