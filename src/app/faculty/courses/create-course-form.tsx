"use client";

import { useState, useTransition } from "react";

import { createCourseAction } from "./actions";

export function CreateCourseForm() {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  return (
    <form
      action={(formData) => {
        setError(null);
        startTransition(async () => {
          const result = await createCourseAction(formData);
          if (result && result.ok === false) setError(result.error);
        });
      }}
      className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-[2fr_1fr_auto]"
    >
      <input
        name="name"
        placeholder="Course name (e.g. Advanced Pharmacology)"
        required
        className="rounded-md border border-slate-300 px-3 py-1.5 text-sm"
      />
      <input
        name="term"
        placeholder="Term (optional, e.g. Spring 2027)"
        className="rounded-md border border-slate-300 px-3 py-1.5 text-sm"
      />
      <button
        type="submit"
        disabled={pending}
        className="rounded-md bg-slate-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60"
      >
        {pending ? "Creating…" : "Create course"}
      </button>
      {error ? (
        <p className="sm:col-span-3 text-sm text-red-700">{error}</p>
      ) : null}
    </form>
  );
}
