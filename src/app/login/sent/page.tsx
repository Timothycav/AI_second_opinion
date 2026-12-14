export const dynamic = "force-dynamic";

export default function LoginSentPage() {
  return (
    <main className="mx-auto flex min-h-[calc(100vh-40px)] max-w-md flex-col justify-center gap-4 p-8">
      <h1 className="text-2xl font-semibold tracking-tight">Check your email</h1>
      <p className="text-sm text-slate-600">
        If that email is valid, a sign-in link is on its way. The link expires in 15 minutes
        and can only be used once.
      </p>
      <p className="text-sm text-slate-500">
        Didn&apos;t get it? Check spam, then try again from the{" "}
        <a href="/login" className="text-slate-900 underline">
          sign-in page
        </a>
        .
      </p>
    </main>
  );
}
