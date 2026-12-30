"use client";

import { useState, useTransition } from "react";

import { createCourseAction } from "./actions";

export function CreateCourseForm({ showResearchFields }: { showResearchFields: boolean }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [researchEnabled, setResearchEnabled] = useState(false);

  return (
    <form
      action={(formData) => {
        setError(null);
        startTransition(async () => {
          const result = await createCourseAction(formData);
          if (result && result.ok === false) setError(result.error);
        });
      }}
      className="mt-3 flex flex-col gap-3"
    >
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-[2fr_1fr_auto]">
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
        <button type="submit" disabled={pending} className="btn btn-primary">
          {pending ? "Creating…" : "Create course"}
        </button>
      </div>

      {showResearchFields ? (
        <fieldset className="rounded-md border border-slate-200 bg-white p-4">
          <legend className="text-sm font-semibold text-slate-900">
            Research study labels (optional)
          </legend>
          <p className="mt-1 text-xs text-slate-600">
            Populate these if you plan to export this course&apos;s de-identified
            attempt data for a research study. Nothing is exported until students
            consent.
          </p>
          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <input name="term_label" placeholder="Term label (e.g. Fall 2027)" className="input" />
            <input name="program" placeholder="Program (e.g. PharmD)" className="input" />
            <input name="level" placeholder="Level (e.g. P2)" className="input" />
            <input
              name="irb_protocol_number"
              placeholder="IRB protocol number"
              className="input"
            />
          </div>
          <label className="mt-3 inline-flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              name="research_enabled"
              value="1"
              checked={researchEnabled}
              onChange={(e) => setResearchEnabled(e.target.checked)}
              className="h-4 w-4"
            />
            <span>Enable research export for this course</span>
          </label>
          {researchEnabled ? (
            <label className="mt-3 flex flex-col gap-1">
              <span className="text-xs font-medium text-slate-900">
                Consent text shown to students (optional — a default is used if blank)
              </span>
              <textarea
                name="consent_text"
                rows={4}
                className="rounded-md border border-slate-300 px-3 py-1.5 text-sm"
                placeholder="Your participation is voluntary…"
              />
            </label>
          ) : null}
        </fieldset>
      ) : null}

      {error ? <p className="form-error">{error}</p> : null}
    </form>
  );
}
