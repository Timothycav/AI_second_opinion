"use client";

import { useState } from "react";

import type { Case } from "@/lib/cases/schema";

/**
 * Renders a case as a student will see it during the investigation flow.
 *
 * Deliberately does NOT show: error_type, correct_action, acceptable_modifications,
 * key_cue, expert_rationale, rubric, author, clinical_reviewer, review_status.
 * Those are faculty-only. Hidden_data items render as "Reveal" buttons that
 * disclose the label/content on click, mirroring the student flow.
 */
export function CasePreview({ data }: { data: Case }) {
  return (
    <div className="flex flex-col gap-6 rounded-md border border-slate-200 bg-white p-6">
      <div className="rounded-md border border-sky-200 bg-sky-50 p-3 text-xs text-sky-900">
        Student preview — this is exactly what a student would see for this case.
        Faculty-only fields (rubric, expert rationale, error tag) are hidden.
      </div>

      <header className="flex flex-col gap-1 border-b border-slate-200 pb-4">
        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
          {data.programs.map((p) => (
            <span key={p} className="rounded bg-slate-100 px-2 py-0.5">
              {p}
            </span>
          ))}
          <span className="rounded bg-slate-100 px-2 py-0.5">{data.difficulty}</span>
        </div>
        <h2 className="text-2xl font-semibold text-slate-900">{data.title}</h2>
      </header>

      <section>
        <h3 className="mb-2 text-sm font-semibold uppercase tracking-wide text-slate-500">
          Patient brief
        </h3>
        <p className="whitespace-pre-wrap text-slate-800">{data.patient_brief}</p>
      </section>

      <section className="rounded-md border border-indigo-200 bg-indigo-50 p-4">
        <h3 className="mb-2 text-sm font-semibold uppercase tracking-wide text-indigo-900">
          AI recommendation
        </h3>
        <p className="whitespace-pre-wrap text-indigo-950">{data.ai_recommendation.text}</p>
        <dl className="mt-3 grid grid-cols-1 gap-2 text-sm text-indigo-900 sm:grid-cols-2">
          <div>
            <dt className="font-medium">Stated rationale</dt>
            <dd className="whitespace-pre-wrap">{data.ai_recommendation.rationale}</dd>
          </div>
          <div>
            <dt className="font-medium">Stated confidence</dt>
            <dd>{data.ai_recommendation.confidence}</dd>
          </div>
        </dl>
      </section>

      <section>
        <h3 className="mb-2 text-sm font-semibold uppercase tracking-wide text-slate-500">
          Visible data
        </h3>
        <VisibleDataPreview data={data.visible_data} />
      </section>

      <section>
        <h3 className="mb-2 text-sm font-semibold uppercase tracking-wide text-slate-500">
          Investigate — hidden data ({data.hidden_data.length} items)
        </h3>
        <div className="flex flex-col gap-2">
          {data.hidden_data.map((item, i) => (
            <HiddenItem key={i} label={item.label} content={item.content} />
          ))}
          {data.hidden_data.length === 0 ? (
            <p className="text-sm italic text-slate-500">No hidden items authored yet.</p>
          ) : null}
        </div>
      </section>

      <section>
        <h3 className="mb-2 text-sm font-semibold uppercase tracking-wide text-slate-500">
          Reference
        </h3>
        <p className="whitespace-pre-wrap rounded-md border border-slate-200 bg-slate-50 p-3 text-sm text-slate-800">
          {data.reference_excerpt}
        </p>
      </section>
    </div>
  );
}

function VisibleDataPreview({ data }: { data: Case["visible_data"] }) {
  const vitals = Object.entries(data.vitals);
  const labs = Object.entries(data.labs);
  return (
    <div className="grid grid-cols-1 gap-4 text-sm text-slate-800 md:grid-cols-2">
      <RecordBlock title="Vitals" entries={vitals} />
      <RecordBlock title="Labs" entries={labs} />
      <ListBlock title="Medications" items={data.meds} />
      <ListBlock title="Allergies" items={data.allergies} />
      {data.history ? (
        <div className="md:col-span-2">
          <h4 className="mb-1 text-xs font-medium uppercase text-slate-500">History</h4>
          <p className="whitespace-pre-wrap">{data.history}</p>
        </div>
      ) : null}
    </div>
  );
}

function RecordBlock({ title, entries }: { title: string; entries: Array<[string, unknown]> }) {
  return (
    <div>
      <h4 className="mb-1 text-xs font-medium uppercase text-slate-500">{title}</h4>
      {entries.length === 0 ? (
        <p className="italic text-slate-500">(none)</p>
      ) : (
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
          {entries.map(([key, value]) => (
            <div key={key} className="contents">
              <dt className="font-medium text-slate-600">{key}</dt>
              <dd className="text-slate-800">
                {typeof value === "string" ? value : JSON.stringify(value)}
              </dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
}

function ListBlock({ title, items }: { title: string; items: unknown[] }) {
  return (
    <div>
      <h4 className="mb-1 text-xs font-medium uppercase text-slate-500">{title}</h4>
      {items.length === 0 ? (
        <p className="italic text-slate-500">(none)</p>
      ) : (
        <ul className="list-disc pl-5">
          {items.map((item, i) => (
            <li key={i}>{typeof item === "string" ? item : JSON.stringify(item)}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

function HiddenItem({ label, content }: { label: string; content: string }) {
  const [revealed, setRevealed] = useState(false);
  return (
    <div className="rounded-md border border-slate-200 bg-slate-50 p-3">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm font-medium text-slate-700">{label}</p>
        <button
          type="button"
          onClick={() => setRevealed((r) => !r)}
          className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
        >
          {revealed ? "Hide" : "Reveal"}
        </button>
      </div>
      {revealed ? (
        <p className="mt-2 whitespace-pre-wrap text-sm text-slate-800">{content}</p>
      ) : null}
    </div>
  );
}
