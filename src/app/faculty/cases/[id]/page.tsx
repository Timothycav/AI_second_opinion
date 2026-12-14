import Link from "next/link";
import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";

import { db } from "@/db/client";
import { cases } from "@/db/schema/cases";
import { caseToDraft } from "@/lib/cases/draft";
import { rowToCase } from "@/lib/cases/model";

import { CaseEditor } from "../case-editor";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export default async function EditCasePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const rows = await db().select().from(cases).where(eq(cases.slug, id)).limit(1);
  const row = rows[0];
  if (!row) notFound();
  const existing = rowToCase(row);
  const initial = caseToDraft(existing);

  return (
    <main className="mx-auto flex min-h-[calc(100vh-40px)] max-w-4xl flex-col gap-4 p-8">
      <header className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{existing.title || existing.id}</h1>
          <p className="font-mono text-xs text-slate-500">{existing.id}</p>
        </div>
        <Link
          href="/faculty/cases"
          className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-100"
        >
          ← All cases
        </Link>
      </header>
      <CaseEditor mode="edit" initial={initial} />
    </main>
  );
}
