export const dynamic = "force-dynamic";

export default function FacultyHomePage() {
  return (
    <main className="mx-auto flex min-h-[calc(100vh-40px)] max-w-2xl flex-col gap-4 p-8">
      <header className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold tracking-tight">Your courses</h1>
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
        Course creation, case authoring, and the dashboard land here. First flows ship with
        AIS-5, AIS-7, and AIS-9.
      </p>
    </main>
  );
}
