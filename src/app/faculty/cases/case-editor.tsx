"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import type { z } from "zod";

import {
  CaseSchema,
  type Case,
  type CaseCorrectAction,
  type CaseDifficulty,
  type CaseErrorType,
  type CaseReviewStatus,
  type HiddenDataItem,
  type RubricCriterion,
} from "@/lib/cases/schema";
import { caseToDraft, draftToCaseInput } from "@/lib/cases/draft";
import type { CaseDraft, KeyValueRow } from "@/lib/cases/draft";

import { CasePreview } from "./case-preview";

const ERROR_TYPES: Array<{ value: CaseErrorType; label: string }> = [
  { value: "FAB", label: "FAB — Fabrication" },
  { value: "OUT", label: "OUT — Outdated guideline" },
  { value: "BIAS", label: "BIAS — Biased reasoning" },
  { value: "POP", label: "POP — Wrong population" },
  { value: "MISS", label: "MISS — Missed finding" },
  { value: "ANCH", label: "ANCH — Anchoring" },
  { value: "NONE", label: "NONE — Correct recommendation" },
];

const DIFFICULTIES: CaseDifficulty[] = ["introductory", "intermediate", "advanced"];
const CORRECT_ACTIONS: CaseCorrectAction[] = ["accept", "modify", "reject"];
const REVIEW_STATUSES: CaseReviewStatus[] = ["draft", "reviewed", "published"];

type FieldErrors = Record<string, string>;

function issuesToFieldErrors(issues: z.ZodIssue[]): FieldErrors {
  const errors: FieldErrors = {};
  for (const issue of issues) {
    const key = issue.path.join(".");
    if (!errors[key]) errors[key] = issue.message;
  }
  return errors;
}

export function CaseEditor({
  mode,
  initial,
}: {
  mode: "create" | "edit";
  initial: CaseDraft;
}) {
  const router = useRouter();
  const [draft, setDraft] = useState<CaseDraft>(initial);
  const [view, setView] = useState<"form" | "preview">("form");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const previewCase = useMemo(() => {
    const draftInput = draftToCaseInput(draft, "draft");
    const parsed = CaseSchema.safeParse(draftInput);
    if (parsed.success) return { ok: true as const, data: parsed.data };
    return { ok: false as const, issues: parsed.error.issues };
  }, [draft]);

  function fieldError(path: string): string | undefined {
    return errors[path];
  }

  async function submit(target: CaseReviewStatus) {
    setSaving(true);
    setServerError(null);
    try {
      const candidate = draftToCaseInput(draft, target);
      const parsed = CaseSchema.safeParse(candidate);
      if (!parsed.success) {
        setErrors(issuesToFieldErrors(parsed.error.issues));
        setSaving(false);
        return;
      }
      setErrors({});

      const url = mode === "create" ? "/api/cases" : `/api/cases/${encodeURIComponent(draft.id)}`;
      const method = mode === "create" ? "POST" : "PUT";
      const res = await fetch(url, {
        method,
        headers: { "content-type": "application/json" },
        body: JSON.stringify(parsed.data),
      });

      if (!res.ok) {
        const payload: unknown = await res.json().catch(() => ({}));
        const body = payload as { error?: string; issues?: z.ZodIssue[] };
        if (body.issues && Array.isArray(body.issues)) {
          setErrors(issuesToFieldErrors(body.issues));
        }
        setServerError(body.error ?? `request failed (${res.status})`);
        setSaving(false);
        return;
      }

      const responseJson = (await res.json()) as { case: Case };
      setDraft(caseToDraft(responseJson.case));
      if (mode === "create") {
        router.push(`/faculty/cases/${encodeURIComponent(responseJson.case.id)}`);
      } else {
        router.refresh();
      }
    } catch (err) {
      setServerError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-3">
        <button
          type="button"
          onClick={() => setView("form")}
          className={`rounded-md px-3 py-1.5 text-sm font-medium ${
            view === "form"
              ? "bg-slate-900 text-white"
              : "border border-slate-300 bg-white text-slate-700 hover:bg-slate-100"
          }`}
        >
          Edit
        </button>
        <button
          type="button"
          onClick={() => setView("preview")}
          className={`rounded-md px-3 py-1.5 text-sm font-medium ${
            view === "preview"
              ? "bg-slate-900 text-white"
              : "border border-slate-300 bg-white text-slate-700 hover:bg-slate-100"
          }`}
        >
          Preview as student
        </button>
        <div className="ml-auto flex items-center gap-2">
          <button
            type="button"
            disabled={saving}
            onClick={() => submit("draft")}
            className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50"
          >
            {saving ? "Saving…" : "Save draft"}
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => submit("published")}
            className="rounded-md bg-emerald-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
          >
            {saving ? "Publishing…" : "Publish"}
          </button>
        </div>
      </div>

      {serverError ? (
        <p
          role="alert"
          className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800"
        >
          {serverError}
        </p>
      ) : null}

      {view === "preview" ? (
        previewCase.ok ? (
          <CasePreview data={previewCase.data} />
        ) : (
          <div className="rounded-md border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
            <p className="font-medium">Cannot preview yet — fix these fields first.</p>
            <ul className="mt-2 list-disc pl-5">
              {previewCase.issues.map((issue, i) => (
                <li key={i}>
                  <code className="font-mono text-xs">{issue.path.join(".") || "(root)"}</code>
                  <span className="ml-2">{issue.message}</span>
                </li>
              ))}
            </ul>
          </div>
        )
      ) : (
        <CaseForm
          draft={draft}
          setDraft={setDraft}
          fieldError={fieldError}
          mode={mode}
        />
      )}
    </div>
  );
}

function CaseForm({
  draft,
  setDraft,
  fieldError,
  mode,
}: {
  draft: CaseDraft;
  setDraft: (update: (prev: CaseDraft) => CaseDraft) => void;
  fieldError: (path: string) => string | undefined;
  mode: "create" | "edit";
}) {
  function set<K extends keyof CaseDraft>(key: K, value: CaseDraft[K]) {
    setDraft((prev) => ({ ...prev, [key]: value }));
  }

  return (
    <div className="flex flex-col gap-8">
      <Section title="Identity">
        <Field label="Case id (slug)" error={fieldError("id")} hint="Letters, digits, dashes. Used in URLs.">
          <input
            type="text"
            value={draft.id}
            disabled={mode === "edit"}
            onChange={(e) => set("id", e.target.value)}
            className="w-full rounded-md border border-slate-300 px-3 py-2 disabled:bg-slate-100 disabled:text-slate-500"
            placeholder="case-008"
          />
        </Field>
        <Field label="Title" error={fieldError("title")}>
          <input
            type="text"
            value={draft.title}
            onChange={(e) => set("title", e.target.value)}
            className="w-full rounded-md border border-slate-300 px-3 py-2"
            placeholder="Chest pain in a 34-year-old"
          />
        </Field>
        <Field label="Difficulty" error={fieldError("difficulty")}>
          <select
            value={draft.difficulty}
            onChange={(e) => set("difficulty", e.target.value as CaseDifficulty)}
            className="w-full rounded-md border border-slate-300 bg-white px-3 py-2"
          >
            {DIFFICULTIES.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
        </Field>
        <StringList
          label="Programs"
          error={fieldError("programs")}
          values={draft.programs}
          setValues={(values) => set("programs", values)}
          placeholder="nursing"
          hint="At least one. e.g. nursing, PA, medicine."
        />
      </Section>

      <Section title="Patient">
        <Field label="Patient brief" error={fieldError("patient_brief")} hint="Short narrative (<2000 chars).">
          <textarea
            rows={5}
            value={draft.patient_brief}
            onChange={(e) => set("patient_brief", e.target.value)}
            className="w-full rounded-md border border-slate-300 px-3 py-2 font-sans"
          />
        </Field>
      </Section>

      <Section title="Visible data (what the student sees up front)">
        <KeyValueEditor
          label="Vitals"
          rows={draft.visible_data.vitals}
          setRows={(rows) =>
            setDraft((prev) => ({
              ...prev,
              visible_data: { ...prev.visible_data, vitals: rows },
            }))
          }
          keyPlaceholder="BP"
          valuePlaceholder="128/82"
        />
        <KeyValueEditor
          label="Labs"
          rows={draft.visible_data.labs}
          setRows={(rows) =>
            setDraft((prev) => ({
              ...prev,
              visible_data: { ...prev.visible_data, labs: rows },
            }))
          }
          keyPlaceholder="Troponin"
          valuePlaceholder="0.02 ng/mL"
        />
        <StringList
          label="Medications"
          values={draft.visible_data.meds}
          setValues={(values) =>
            setDraft((prev) => ({
              ...prev,
              visible_data: { ...prev.visible_data, meds: values },
            }))
          }
          placeholder="Lisinopril 10mg daily"
        />
        <StringList
          label="Allergies"
          values={draft.visible_data.allergies}
          setValues={(values) =>
            setDraft((prev) => ({
              ...prev,
              visible_data: { ...prev.visible_data, allergies: values },
            }))
          }
          placeholder="NKDA"
        />
        <Field label="History">
          <textarea
            rows={3}
            value={draft.visible_data.history}
            onChange={(e) =>
              setDraft((prev) => ({
                ...prev,
                visible_data: { ...prev.visible_data, history: e.target.value },
              }))
            }
            className="w-full rounded-md border border-slate-300 px-3 py-2 font-sans"
          />
        </Field>
      </Section>

      <Section title="Hidden data (revealable during investigation)">
        <HiddenDataEditor
          items={draft.hidden_data}
          setItems={(items) => set("hidden_data", items)}
          fieldError={fieldError}
        />
      </Section>

      <Section title="Reference excerpt">
        <Field
          label="Reference excerpt"
          error={fieldError("reference_excerpt")}
          hint="Short authoritative passage students can consult during investigation."
        >
          <textarea
            rows={5}
            value={draft.reference_excerpt}
            onChange={(e) => set("reference_excerpt", e.target.value)}
            className="w-full rounded-md border border-slate-300 px-3 py-2 font-sans"
          />
        </Field>
      </Section>

      <Section title="AI recommendation (scripted — never model-generated)">
        <Field label="Recommendation text" error={fieldError("ai_recommendation.text")}>
          <textarea
            rows={3}
            value={draft.ai_recommendation.text}
            onChange={(e) =>
              setDraft((prev) => ({
                ...prev,
                ai_recommendation: { ...prev.ai_recommendation, text: e.target.value },
              }))
            }
            className="w-full rounded-md border border-slate-300 px-3 py-2 font-sans"
          />
        </Field>
        <Field label="Stated rationale" error={fieldError("ai_recommendation.rationale")}>
          <textarea
            rows={3}
            value={draft.ai_recommendation.rationale}
            onChange={(e) =>
              setDraft((prev) => ({
                ...prev,
                ai_recommendation: { ...prev.ai_recommendation, rationale: e.target.value },
              }))
            }
            className="w-full rounded-md border border-slate-300 px-3 py-2 font-sans"
          />
        </Field>
        <Field label="Stated confidence" error={fieldError("ai_recommendation.confidence")}>
          <input
            type="text"
            value={draft.ai_recommendation.confidence}
            onChange={(e) =>
              setDraft((prev) => ({
                ...prev,
                ai_recommendation: { ...prev.ai_recommendation, confidence: e.target.value },
              }))
            }
            className="w-full rounded-md border border-slate-300 px-3 py-2"
            placeholder="High (87%)"
          />
        </Field>
      </Section>

      <Section title="Expected evaluation (hidden from students)">
        <Field label="Error type" error={fieldError("error_type")}>
          <select
            value={draft.error_type}
            onChange={(e) => set("error_type", e.target.value as CaseErrorType)}
            className="w-full rounded-md border border-slate-300 bg-white px-3 py-2"
          >
            {ERROR_TYPES.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Correct action" error={fieldError("correct_action")}>
          <select
            value={draft.correct_action}
            onChange={(e) => set("correct_action", e.target.value as CaseCorrectAction)}
            className="w-full rounded-md border border-slate-300 bg-white px-3 py-2"
          >
            {CORRECT_ACTIONS.map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
          </select>
        </Field>
        {draft.correct_action === "modify" ? (
          <StringList
            label="Acceptable modifications"
            error={fieldError("acceptable_modifications")}
            values={draft.acceptable_modifications}
            setValues={(values) => set("acceptable_modifications", values)}
            placeholder="Repeat troponin in 3h before discharge"
            hint="Required when correct_action is 'modify'."
          />
        ) : null}
        <Field label="Key cue" error={fieldError("key_cue")} hint="The single most important piece of information.">
          <input
            type="text"
            value={draft.key_cue}
            onChange={(e) => set("key_cue", e.target.value)}
            className="w-full rounded-md border border-slate-300 px-3 py-2"
          />
        </Field>
        <Field label="Expert rationale" error={fieldError("expert_rationale")}>
          <textarea
            rows={4}
            value={draft.expert_rationale}
            onChange={(e) => set("expert_rationale", e.target.value)}
            className="w-full rounded-md border border-slate-300 px-3 py-2 font-sans"
          />
        </Field>
      </Section>

      <Section title="Rubric">
        <RubricEditor
          rows={draft.rubric}
          setRows={(rows) => set("rubric", rows)}
          fieldError={fieldError}
        />
      </Section>

      <Section title="Authorship & review">
        <Field label="Author" error={fieldError("author")}>
          <input
            type="text"
            value={draft.author}
            onChange={(e) => set("author", e.target.value)}
            className="w-full rounded-md border border-slate-300 px-3 py-2"
          />
        </Field>
        <Field
          label="Clinical reviewer"
          error={fieldError("clinical_reviewer")}
          hint="Required before this case can be published."
        >
          <input
            type="text"
            value={draft.clinical_reviewer}
            onChange={(e) => set("clinical_reviewer", e.target.value)}
            className="w-full rounded-md border border-slate-300 px-3 py-2"
          />
        </Field>
        <Field label="Review status" error={fieldError("review_status")}>
          <select
            value={draft.review_status}
            onChange={(e) => set("review_status", e.target.value as CaseReviewStatus)}
            className="w-full rounded-md border border-slate-300 bg-white px-3 py-2"
          >
            {REVIEW_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </Field>
      </Section>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-md border border-slate-200 bg-white p-5">
      <h2 className="mb-4 text-lg font-semibold text-slate-900">{title}</h2>
      <div className="flex flex-col gap-4">{children}</div>
    </section>
  );
}

function Field({
  label,
  error,
  hint,
  children,
}: {
  label: string;
  error?: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1">
      <label className="text-sm font-medium text-slate-700">{label}</label>
      {children}
      {hint ? <p className="text-xs text-slate-500">{hint}</p> : null}
      {error ? <p className="text-xs text-red-700">{error}</p> : null}
    </div>
  );
}

function StringList({
  label,
  error,
  values,
  setValues,
  placeholder,
  hint,
}: {
  label: string;
  error?: string;
  values: string[];
  setValues: (values: string[]) => void;
  placeholder?: string;
  hint?: string;
}) {
  return (
    <div className="flex flex-col gap-1">
      <label className="text-sm font-medium text-slate-700">{label}</label>
      <div className="flex flex-col gap-2">
        {values.map((value, i) => (
          <div key={i} className="flex items-center gap-2">
            <input
              type="text"
              value={value}
              onChange={(e) => {
                const next = [...values];
                next[i] = e.target.value;
                setValues(next);
              }}
              placeholder={placeholder}
              className="w-full rounded-md border border-slate-300 px-3 py-2"
            />
            <button
              type="button"
              onClick={() => setValues(values.filter((_, idx) => idx !== i))}
              className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs text-slate-600 hover:bg-slate-100"
              aria-label={`Remove ${label} ${i + 1}`}
            >
              Remove
            </button>
          </div>
        ))}
        <button
          type="button"
          onClick={() => setValues([...values, ""])}
          className="self-start rounded-md border border-slate-300 bg-white px-3 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
        >
          + Add {label.toLowerCase()}
        </button>
      </div>
      {hint ? <p className="text-xs text-slate-500">{hint}</p> : null}
      {error ? <p className="text-xs text-red-700">{error}</p> : null}
    </div>
  );
}

function KeyValueEditor({
  label,
  rows,
  setRows,
  keyPlaceholder,
  valuePlaceholder,
}: {
  label: string;
  rows: KeyValueRow[];
  setRows: (rows: KeyValueRow[]) => void;
  keyPlaceholder?: string;
  valuePlaceholder?: string;
}) {
  return (
    <div className="flex flex-col gap-1">
      <label className="text-sm font-medium text-slate-700">{label}</label>
      <div className="flex flex-col gap-2">
        {rows.map((row, i) => (
          <div key={i} className="flex items-center gap-2">
            <input
              type="text"
              value={row.key}
              onChange={(e) => {
                const next = [...rows];
                next[i] = { ...row, key: e.target.value };
                setRows(next);
              }}
              placeholder={keyPlaceholder}
              className="w-1/3 rounded-md border border-slate-300 px-3 py-2"
            />
            <input
              type="text"
              value={row.value}
              onChange={(e) => {
                const next = [...rows];
                next[i] = { ...row, value: e.target.value };
                setRows(next);
              }}
              placeholder={valuePlaceholder}
              className="w-full rounded-md border border-slate-300 px-3 py-2"
            />
            <button
              type="button"
              onClick={() => setRows(rows.filter((_, idx) => idx !== i))}
              className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs text-slate-600 hover:bg-slate-100"
              aria-label={`Remove ${label} ${i + 1}`}
            >
              Remove
            </button>
          </div>
        ))}
        <button
          type="button"
          onClick={() => setRows([...rows, { key: "", value: "" }])}
          className="self-start rounded-md border border-slate-300 bg-white px-3 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
        >
          + Add row
        </button>
      </div>
    </div>
  );
}

function HiddenDataEditor({
  items,
  setItems,
  fieldError,
}: {
  items: HiddenDataItem[];
  setItems: (items: HiddenDataItem[]) => void;
  fieldError: (path: string) => string | undefined;
}) {
  return (
    <div className="flex flex-col gap-3">
      {items.map((item, i) => (
        <div key={i} className="flex flex-col gap-2 rounded-md border border-slate-200 bg-slate-50 p-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium uppercase text-slate-500">Item {i + 1}</span>
            <button
              type="button"
              onClick={() => setItems(items.filter((_, idx) => idx !== i))}
              className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs text-slate-600 hover:bg-slate-100"
            >
              Remove
            </button>
          </div>
          <Field label="Label" error={fieldError(`hidden_data.${i}.label`)}>
            <input
              type="text"
              value={item.label}
              onChange={(e) => {
                const next = [...items];
                next[i] = { ...item, label: e.target.value };
                setItems(next);
              }}
              className="w-full rounded-md border border-slate-300 px-3 py-2"
              placeholder="Full troponin trend"
            />
          </Field>
          <Field label="Content" error={fieldError(`hidden_data.${i}.content`)}>
            <textarea
              rows={3}
              value={item.content}
              onChange={(e) => {
                const next = [...items];
                next[i] = { ...item, content: e.target.value };
                setItems(next);
              }}
              className="w-full rounded-md border border-slate-300 px-3 py-2 font-sans"
              placeholder="0.02 → 0.21 ng/mL at 3h"
            />
          </Field>
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              checked={item.is_key_cue}
              onChange={(e) => {
                const next = [...items];
                next[i] = { ...item, is_key_cue: e.target.checked };
                setItems(next);
              }}
              className="rounded border-slate-300"
            />
            <span>This is the key cue</span>
          </label>
        </div>
      ))}
      <button
        type="button"
        onClick={() => setItems([...items, { label: "", content: "", is_key_cue: false }])}
        className="self-start rounded-md border border-slate-300 bg-white px-3 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
      >
        + Add hidden item
      </button>
    </div>
  );
}

function RubricEditor({
  rows,
  setRows,
  fieldError,
}: {
  rows: RubricCriterion[];
  setRows: (rows: RubricCriterion[]) => void;
  fieldError: (path: string) => string | undefined;
}) {
  return (
    <div className="flex flex-col gap-2">
      {rows.map((row, i) => (
        <div key={i} className="flex items-start gap-2">
          <div className="w-full">
            <input
              type="text"
              value={row.criterion}
              onChange={(e) => {
                const next = [...rows];
                next[i] = { ...row, criterion: e.target.value };
                setRows(next);
              }}
              className="w-full rounded-md border border-slate-300 px-3 py-2"
              placeholder="Identifies the key cue"
            />
            {fieldError(`rubric.${i}.criterion`) ? (
              <p className="mt-1 text-xs text-red-700">{fieldError(`rubric.${i}.criterion`)}</p>
            ) : null}
          </div>
          <div className="w-24">
            <input
              type="number"
              min={1}
              value={row.points}
              onChange={(e) => {
                const next = [...rows];
                next[i] = { ...row, points: Number(e.target.value) || 1 };
                setRows(next);
              }}
              className="w-full rounded-md border border-slate-300 px-3 py-2"
            />
            {fieldError(`rubric.${i}.points`) ? (
              <p className="mt-1 text-xs text-red-700">{fieldError(`rubric.${i}.points`)}</p>
            ) : null}
          </div>
          <button
            type="button"
            onClick={() => setRows(rows.filter((_, idx) => idx !== i))}
            className="rounded-md border border-slate-300 bg-white px-2 py-2 text-xs text-slate-600 hover:bg-slate-100"
          >
            Remove
          </button>
        </div>
      ))}
      {fieldError("rubric") ? (
        <p className="text-xs text-red-700">{fieldError("rubric")}</p>
      ) : null}
      <button
        type="button"
        onClick={() => setRows([...rows, { criterion: "", points: 1 }])}
        className="self-start rounded-md border border-slate-300 bg-white px-3 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
      >
        + Add criterion
      </button>
    </div>
  );
}
