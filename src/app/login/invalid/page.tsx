export const dynamic = "force-dynamic";

export default function LoginInvalidPage() {
  return (
    <main className="page page-sm min-h-[calc(100vh-40px)] justify-center">
      <div className="card">
        <h1 className="page-title">Link is no longer valid</h1>
        <p className="hint mt-3">
          Sign-in links expire after 15 minutes and can only be used once.
          Request a fresh link from the sign-in page.
        </p>
        <a href="/login" className="btn btn-primary mt-5 w-full sm:w-auto">
          Back to sign in
        </a>
      </div>
    </main>
  );
}
