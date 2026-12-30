"use client";

import { useMemo, useState, useTransition } from "react";

import {
  computeNoneFraction,
  formatPercent,
  type NoneFractionStatus,
} from "@/lib/courses/none-fraction";
import { taxonomyLabel } from "@/lib/taxonomy/labels";

import { createCaseSetAction } from "../../courses/actions";

type AvailableCase = {
  id: string;
  slug: string;
  title: string;
  errorType: string;
  difficulty: string;
};

const STATUS_TONE: Record<NoneFractionStatus, string> = {
  empty: "bg-slate-100 text-slate-700",
  low: "bg-amber-100 text-amber-800",
  ok: "bg-emerald-100 text-emerald-800",
  high: "bg-amber-100 text-amber-800",
};

export function CaseSetBuilder({
  availableCases,
  showStudyLabel,
}: {
  availableCases: AvailableCase[];
  showStudyLabel: boolean;
}) {
  const [name, setName] = useState("");
  const [studyLabel, setStudyLabel] = useState<"" | "pre_test" | "post_test" | "practice">("");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const selectedList = useMemo(
    () => availableCases.filter((c) => selected.has(c.id)),
    [availableCases, selected],
  );
  const summary = useMemo(
    () => computeNoneFraction(selectedList.map((c) => c.errorType)),
    [selectedList],
  );

  function toggle(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  return (
    <form
      action={(formData) => {
        setError(null);
        // Preserve selection order (insertion order into the Set).
        for (const id of selected) formData.append("case_ids", id);
        startTransition(async () => {
          const result = await createCaseSetAction(formData);
          if (result && result.ok === false) setError(result.error);
        });
      }}
      className="flex flex-col gap-4"
    >
      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium text-slate-900">Set name</span>
        <input
          name="name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="e.g. Week 3 — adverse reactions"
          required
          className="rounded-md border border-slate-300 px-3 py-1.5 text-sm"
        />
      </label>

      {showStudyLabel ? (
        <label className="flex flex-col gap-1">
          <span className="text-sm font-medium text-slate-900">Study label</span>
          <select
            name="study_label"
            value={studyLabel}
            onChange={(e) =>
              setStudyLabel(e.target.value as "" | "pre_test" | "post_test" | "practice")
            }
            className="rounded-md border border-slate-300 px-3 py-1.5 text-sm"
          >
            <option value="">(none)</option>
            <option value="pre_test">Pre-test</option>
            <option value="post_test">Post-test</option>
            <option value="practice">Practice</option>
          </select>
          <span className="text-xs text-slate-500">
            Used in the research export codebook. Independent of pre/post dashboard tags.
          </span>
        </label>
      ) : null}

      <section className="rounded-md border border-slate-200 bg-white p-4">
        <header className="flex items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              NONE-case mix ({summary.none} of {summary.total})
            </h2>
            {summary.warning ? (
              <p className="mt-1 text-xs text-amber-800">{summary.warning}</p>
            ) : (
              <p className="mt-1 text-xs text-emerald-800">
                Good mix — within the 25–30% target.
              </p>
            )}
          </div>
          <span
            className={`rounded px-2 py-1 text-xs font-medium ${STATUS_TONE[summary.status]}`}
          >
            {formatPercent(summary.fractionBp)} NONE
          </span>
        </header>
      </section>

      <section className="rounded-md border border-slate-200 bg-white">
        <header className="border-b border-slate-100 px-4 py-2 text-sm font-semibold text-slate-900">
          Published cases
        </header>
        <ul className="divide-y divide-slate-100">
          {availableCases.map((c) => {
            const checked = selected.has(c.id);
            return (
              <li key={c.id} className="flex items-center gap-3 px-4 py-2">
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => toggle(c.id)}
                  className="h-4 w-4"
                />
                <div className="flex-1">
                  <div className="text-sm text-slate-900">{c.title}</div>
                  <div className="text-xs text-slate-500">
                    <span className="font-mono">{c.slug}</span> · {c.difficulty}
                  </div>
                </div>
                <span
                  title={taxonomyLabel(c.errorType)}
                  className={`rounded px-2 py-0.5 text-xs font-medium ${
                    c.errorType === "NONE"
                      ? "bg-emerald-100 text-emerald-800"
                      : "bg-slate-100 text-slate-700"
                  }`}
                >
                  {c.errorType}: {taxonomyLabel(c.errorType)}
                </span>
              </li>
            );
          })}
        </ul>
      </section>

      {error ? <p className="text-sm text-red-700">{error}</p> : null}

      <div className="flex justify-end">
        <button
          type="submit"
          disabled={pending || selected.size === 0 || name.trim().length < 2}
          className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {pending ? "Saving…" : "Create case set"}
        </button>
      </div>
    </form>
  );
}
