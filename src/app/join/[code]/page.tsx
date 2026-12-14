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

  const { created } = await enrollStudent({
    courseId: course.id,
    studentUserId: session.uid,
  });
  const qs = new URLSearchParams({
    joined: course.id,
    ...(created ? { status: "new" } : { status: "existing" }),
  });
  redirect(`${STUDENT_HOME_PATH}?${qs.toString()}`);
}

function renderNotFound(code: string) {
  return (
    <main className="mx-auto flex min-h-[calc(100vh-40px)] max-w-md flex-col justify-center gap-4 p-8">
      <h1 className="text-xl font-semibold tracking-tight">Invite not found</h1>
      <p className="text-sm text-slate-600">
        We couldn&apos;t find a course with code{" "}
        <span className="font-mono">{code}</span>. Double-check the code with your
        instructor.
      </p>
      <Link
        href={STUDENT_HOME_PATH}
        className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-center text-sm text-slate-700 hover:bg-slate-100"
      >
        Go to your home
      </Link>
    </main>
  );
}

function renderWrongAccount(courseName: string) {
  return (
    <main className="mx-auto flex min-h-[calc(100vh-40px)] max-w-md flex-col justify-center gap-4 p-8">
      <h1 className="text-xl font-semibold tracking-tight">Signed in as faculty</h1>
      <p className="text-sm text-slate-600">
        You&apos;re currently signed in as a faculty account. Only student
        accounts can enroll in <strong>{courseName}</strong>. Sign out and use
        your student email to accept the invite.
      </p>
      <div className="flex gap-2">
        <Link
          href={FACULTY_HOME_PATH}
          className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-100"
        >
          Back to faculty
        </Link>
        <form action="/api/auth/logout" method="post">
          <button
            type="submit"
            className="rounded-md bg-slate-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-800"
          >
            Sign out
          </button>
        </form>
      </div>
    </main>
  );
}
