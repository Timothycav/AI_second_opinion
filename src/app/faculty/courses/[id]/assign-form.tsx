"use client";

import Link from "next/link";
import { useState, useTransition } from "react";

import { formatPercent } from "@/lib/courses/none-fraction";

import { assignCaseSetAction } from "../actions";

type CaseSetOption = {
  id: string;
  name: string;
  caseCount: number;
  noneFractionBp: number;
};

export function AssignCaseSetForm({
  courseId,
  caseSets,
}: {
  courseId: string;
  caseSets: CaseSetOption[];
}) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  if (caseSets.length === 0) {
    return (
      <p className="mt-3 text-sm text-slate-600">
        You have no case sets yet.{" "}
        <Link href="/faculty/case-sets" className="font-medium text-slate-900 underline">
          Create one
        </Link>
        .
      </p>
    );
  }

  return (
    <form
      action={(formData) => {
        setError(null);
        startTransition(async () => {
          const result = await assignCaseSetAction(formData);
          if (result && result.ok === false) setError(result.error);
        });
      }}
      className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-[2fr_1fr_auto]"
    >
      <input type="hidden" name="course_id" value={courseId} />
      <select
        name="case_set_id"
        required
        defaultValue=""
        className="rounded-md border border-slate-300 px-3 py-1.5 text-sm"
      >
        <option value="" disabled>
          Choose a case set…
        </option>
        {caseSets.map((s) => (
          <option key={s.id} value={s.id}>
            {s.name} ({s.caseCount} cases · {formatPercent(s.noneFractionBp)} NONE)
          </option>
        ))}
      </select>
      <input
        type="date"
        name="due_at"
        required
        className="rounded-md border border-slate-300 px-3 py-1.5 text-sm"
      />
      <button
        type="submit"
        disabled={pending}
        className="rounded-md bg-slate-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60"
      >
        {pending ? "Assigning…" : "Assign"}
      </button>
      {error ? (
        <p className="sm:col-span-3 text-sm text-red-700">{error}</p>
      ) : null}
    </form>
  );
}
