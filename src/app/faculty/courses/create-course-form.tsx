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
        className="input"
      />
      <input
        name="term"
        placeholder="Term (optional, e.g. Spring 2027)"
        className="input"
      />
      <button
        type="submit"
        disabled={pending}
        className="btn btn-primary"
      >
        {pending ? "Creating…" : "Create course"}
      </button>
      {error ? (
        <p className="form-error sm:col-span-3">{error}</p>
      ) : null}
    </form>
  );
}
