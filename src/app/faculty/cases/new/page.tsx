import Link from "next/link";

import { getSession } from "@/lib/server/auth/session";
import { makeEmptyDraft } from "@/lib/cases/draft";

import { CaseEditor } from "../case-editor";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export default async function NewCasePage() {
  const session = await getSession();
  const initial = makeEmptyDraft();
  // Pre-fill author with the signed-in faculty uid tail (editable).
  initial.author = session?.uid ? `faculty-${session.uid.slice(0, 8)}` : "";

  return (
    <main className="mx-auto flex min-h-[calc(100vh-40px)] max-w-4xl flex-col gap-4 p-8">
      <header className="flex items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold tracking-tight">New case</h1>
        <Link
          href="/faculty/cases"
          className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-100"
        >
          ← All cases
        </Link>
      </header>
      <CaseEditor mode="create" initial={initial} />
    </main>
  );
}
