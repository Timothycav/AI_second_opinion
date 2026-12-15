export const dynamic = "force-dynamic";

export default function LoginSentPage() {
  return (
    <main className="page page-sm min-h-[calc(100vh-40px)] justify-center">
      <div className="card text-center">
        <h1 className="page-title">Check your email</h1>
        <p className="hint mt-3">
          If that email is valid, a sign-in link is on its way. The link expires
          in 15 minutes and can only be used once.
        </p>
        <p className="mt-4 text-sm text-ink-500">
          Didn&apos;t get it? Check spam, then try again from the{" "}
          <a href="/login" className="font-medium text-brand-700 hover:text-brand-800">
            sign-in page
          </a>
          .
        </p>
      </div>
    </main>
  );
}
