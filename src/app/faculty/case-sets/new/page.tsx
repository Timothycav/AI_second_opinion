import Link from "next/link";
import { asc, eq } from "drizzle-orm";

import { db } from "@/db/client";
import { cases } from "@/db/schema";
import { requireSession } from "@/lib/server/auth/session";

import { CaseSetBuilder } from "./case-set-builder";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export default async function NewCaseSetPage() {
  const session = await requireSession("faculty");
  const published = await db()
    .select({
      id: cases.id,
      slug: cases.slug,
      title: cases.title,
      errorType: cases.errorType,
      difficulty: cases.difficulty,
    })
    .from(cases)
    .where(eq(cases.reviewStatus, "published"))
    .orderBy(asc(cases.slug));

  return (
    <main className="mx-auto flex min-h-[calc(100vh-40px)] max-w-4xl flex-col gap-4 p-8">
      <header className="flex items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold tracking-tight">New case set</h1>
        <Link
          href="/faculty/case-sets"
          className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-100"
        >
          ← All sets
        </Link>
      </header>

      {published.length === 0 ? (
        <p className="rounded-md border border-dashed border-slate-300 bg-white p-4 text-sm text-slate-600">
          No published cases are available yet.{" "}
          <Link href="/faculty/cases" className="font-medium text-slate-900 underline">
            Publish a case first
          </Link>
          .
        </p>
      ) : (
        <CaseSetBuilder
          availableCases={published}
          showStudyLabel={!!session.isResearcher}
        />
      )}
    </main>
  );
}
