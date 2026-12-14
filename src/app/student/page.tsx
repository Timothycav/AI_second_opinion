export const dynamic = "force-dynamic";

export default function StudentHomePage() {
  return (
    <main className="mx-auto flex min-h-[calc(100vh-40px)] max-w-2xl flex-col gap-4 p-8">
      <header className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold tracking-tight">Your cases</h1>
        <form action="/api/auth/logout" method="post">
          <button
            type="submit"
            className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-100"
          >
            Sign out
          </button>
        </form>
      </header>
      <p className="text-sm text-slate-600">
        Case assignments land here once your instructor publishes a case set. The student
        case flow ships with AIS-6.
      </p>
    </main>
  );
}
