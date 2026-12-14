export const dynamic = "force-dynamic";

export default function LoginInvalidPage() {
  return (
    <main className="mx-auto flex min-h-[calc(100vh-40px)] max-w-md flex-col justify-center gap-4 p-8">
      <h1 className="text-2xl font-semibold tracking-tight">Link is no longer valid</h1>
      <p className="text-sm text-slate-600">
        Sign-in links expire after 15 minutes and can only be used once. Request a fresh
        link from the sign-in page.
      </p>
      <a
        href="/login"
        className="inline-block rounded-md bg-slate-900 px-4 py-2 text-center text-sm font-medium text-white hover:bg-slate-800"
      >
        Back to sign in
      </a>
    </main>
  );
}
