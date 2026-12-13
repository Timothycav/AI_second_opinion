export default function HomePage() {
  return (
    <main className="mx-auto flex min-h-[calc(100vh-40px)] max-w-2xl flex-col items-center justify-center gap-6 p-8 text-center">
      <h1 className="text-3xl font-semibold tracking-tight">AI Second Opinion</h1>
      <p className="text-balance text-slate-600">
        Hello, world. The app is up. Pilot features land here starting with{" "}
        <code className="rounded bg-slate-200 px-1 py-0.5 text-sm">AIS-3</code>.
      </p>
      <a
        href="/api/healthz"
        className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm text-slate-700 shadow-sm hover:bg-slate-100"
      >
        /api/healthz
      </a>
    </main>
  );
}
