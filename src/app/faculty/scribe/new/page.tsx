import Link from "next/link";

import { requireSession } from "@/lib/server/auth/session";

import { ScribeEditor, makeEmptyScribeDraft } from "../scribe-editor";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export default async function NewScribeCasePage() {
  const session = await requireSession("faculty");
  const authorSeed = session.uid ? `faculty-${session.uid.slice(0, 8)}` : "";
  const initial = makeEmptyScribeDraft(authorSeed);

  return (
    <main className="mx-auto flex min-h-[calc(100vh-40px)] max-w-4xl flex-col gap-4 p-8">
      <header className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            New Scribe Check case
          </h1>
          <p className="text-sm text-slate-600">
            Author the gold note, transcript, and planted errors. Cases stay in{" "}
            <code>draft</code> until a clinical reviewer signs off.
          </p>
        </div>
        <Link
          href="/faculty/scribe"
          className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-100"
        >
          ← All Scribe cases
        </Link>
      </header>
      <ScribeEditor mode="create" initial={initial} />
    </main>
  );
}
