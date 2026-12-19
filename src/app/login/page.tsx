import { redirect } from "next/navigation";

import { requestMagicLinkAction } from "./actions";
import { LOGIN_SENT_PATH } from "@/lib/server/auth/constants";
import { getSession, homePathForRole } from "@/lib/server/auth/session";

export const dynamic = "force-dynamic";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const session = await getSession();
  if (session) redirect(homePathForRole(session.role));

  const params = await searchParams;
  const error = params.error;

  async function submit(formData: FormData) {
    "use server";
    const email = String(formData.get("email") ?? "");
    const result = await requestMagicLinkAction({ email });
    if (!result.ok) {
      redirect(`/login?error=${encodeURIComponent(result.error)}`);
    }
    redirect(LOGIN_SENT_PATH);
  }

  return (
    <main className="page page-sm min-h-[calc(100vh-40px)] justify-center">
      <div className="flex flex-col items-center gap-2 text-center">
        <span className="appbar-brand-mark h-10 w-10 text-sm" aria-hidden="true">
          AI
        </span>
        <h1 className="page-title">AI Second Opinion</h1>
        <p className="hint max-w-sm">
          A training environment for health-professions students to evaluate
          AI-generated clinical recommendations.
        </p>
      </div>

      <div className="card">
        <h2 className="section-title">Sign in</h2>
        <p className="hint mt-1">
          We&apos;ll email you a one-time sign-in link. No password needed.
        </p>

        <form action={submit} className="mt-4 flex flex-col gap-3">
          <div className="form-row">
            <label htmlFor="email" className="label">
              Email
            </label>
            <input
              id="email"
              name="email"
              type="email"
              required
              autoComplete="email"
              className="input"
              placeholder="you@school.edu"
            />
          </div>
          <button type="submit" className="btn btn-primary">
            Email me a sign-in link
          </button>
        </form>

        {error ? (
          <p role="alert" className="alert-error mt-4">
            {humanizeError(error)}
          </p>
        ) : null}
      </div>

      <p className="text-center text-xs text-ink-500">
        Faculty at an accredited program can sign in directly with a .edu
        email. Students join through a course invite link from their instructor.
      </p>
    </main>
  );
}

function humanizeError(code: string): string {
  switch (code) {
    case "rate_limited_email":
      return "Too many sign-in links requested for this email. Try again in 15 minutes.";
    case "rate_limited_ip":
      return "Too many sign-in requests from your network. Try again in 15 minutes.";
    case "invalid_email":
      return "Please enter a valid email address.";
    case "send_failed":
      return "Could not send the email. Please try again.";
    default:
      return "Something went wrong. Please try again.";
  }
}
