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
    <main className="mx-auto flex min-h-[calc(100vh-40px)] max-w-md flex-col justify-center gap-6 p-8">
      <h1 className="text-2xl font-semibold tracking-tight">Sign in</h1>
      <p className="text-sm text-slate-600">
        We&apos;ll email you a one-time sign-in link. No password.
      </p>

      <form action={submit} className="flex flex-col gap-3">
        <label htmlFor="email" className="text-sm font-medium text-slate-700">
          Email
        </label>
        <input
          id="email"
          name="email"
          type="email"
          required
          autoComplete="email"
          className="rounded-md border border-slate-300 px-3 py-2 text-base shadow-sm focus:border-slate-500 focus:outline-none"
          placeholder="you@school.edu"
        />
        <button
          type="submit"
          className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
        >
          Email me a sign-in link
        </button>
      </form>

      {error ? (
        <p role="alert" className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800">
          {humanizeError(error)}
        </p>
      ) : null}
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
