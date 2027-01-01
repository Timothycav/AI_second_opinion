"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import type { z } from "zod";

import {
  SCRIBE_NOTE_TYPES,
  type SCRIBE_REVIEW_STATUSES,
  SCRIBE_SEVERITIES,
  SCRIBE_TAXONOMY_CODES,
  ScribeCaseAuthored,
  type ScribePlantedError,
  type ScribeTranscriptTurn,
} from "@/lib/scribe/schema";
import { FEATURE_SCRIBE_SUGGEST_ERRORS } from "@config/scribe";
import {
  SCRIBE_SUBTYPE_OTHER,
  subtypesForCode,
  type ScribeCode,
} from "@config/scribe-subtypes";

/**
 * Faculty-facing scribe case editor. One client component backs both
 * `/faculty/scribe/new` and `/faculty/scribe/[slug]/edit`. Publishing is
 * server-validated by `/api/scribe/cases` (POST) and
 * `/api/scribe/cases/:id` (PATCH) — both walk the same `ScribeCaseAuthored`
 * schema. Published rows are locked unless faculty cycles back to draft.
 */

type Draft = {
  id: string;
  slug: string;
  title: string;
  programs: string; // comma-separated in the form; split on save
  note_type: (typeof SCRIBE_NOTE_TYPES)[number];
  student_role: string;
  setting: string;
  patient_brief: string;
  transcriptJson: string; // JSON textarea
  gold_note: string;
  planted_errors: Array<PlantedErrorDraft>;
  clean_note: boolean;
  taxonomy_version: string;
  author: string;
  clinical_reviewer: string;
  review_status: (typeof SCRIBE_REVIEW_STATUSES)[number];
};

type PlantedErrorDraft = {
  id: string;
  gold_text: string;
  error_text: string;
  code: (typeof SCRIBE_TAXONOMY_CODES)[number];
  subtype: string; // final value we commit
  subtypeChoice: string; // the dropdown selection; "other" means use subtype as-is
  severity: (typeof SCRIBE_SEVERITIES)[number];
  transcript_lines: string; // comma-separated integers
  teaching_point: string;
};

export type ScribeDraftInitial = {
  id: string;
  slug: string;
  title: string;
  programs: string[];
  note_type: (typeof SCRIBE_NOTE_TYPES)[number];
  student_role: string;
  setting: string;
  patient_brief: string;
  transcript: ScribeTranscriptTurn[];
  gold_note: string;
  planted_errors: ScribePlantedError[];
  clean_note: boolean;
  taxonomy_version: string;
  author: string;
  clinical_reviewer: string | null;
  review_status: (typeof SCRIBE_REVIEW_STATUSES)[number];
};

function initialToDraft(init: ScribeDraftInitial): Draft {
  return {
    id: init.id,
    slug: init.slug,
    title: init.title,
    programs: init.programs.join(", "),
    note_type: init.note_type,
    student_role: init.student_role,
    setting: init.setting,
    patient_brief: init.patient_brief,
    transcriptJson: JSON.stringify(init.transcript, null, 2),
    gold_note: init.gold_note,
    planted_errors: init.planted_errors.map((e) => {
      const allowed = subtypesForCode(e.code as ScribeCode);
      const isAllowed = allowed.includes(e.subtype);
      return {
        id: e.id,
        gold_text: e.gold_text,
        error_text: e.error_text,
        code: e.code,
        subtype: e.subtype,
        subtypeChoice: isAllowed ? e.subtype : SCRIBE_SUBTYPE_OTHER,
        severity: e.severity,
        transcript_lines: e.transcript_lines.join(", "),
        teaching_point: e.teaching_point,
      };
    }),
    clean_note: init.clean_note,
    taxonomy_version: init.taxonomy_version,
    author: init.author,
    clinical_reviewer: init.clinical_reviewer ?? "",
    review_status: init.review_status,
  };
}

function draftToAuthored(d: Draft): {
  ok: true;
  value: unknown;
} | { ok: false; error: string } {
  let transcript: unknown;
  try {
    transcript = JSON.parse(d.transcriptJson);
  } catch (err) {
    return {
      ok: false,
      error: `Transcript JSON is not valid: ${
        err instanceof Error ? err.message : String(err)
      }`,
    };
  }
  const programs = d.programs
    .split(/[,\n]/)
    .map((p) => p.trim())
    .filter((p) => p.length > 0);
  const planted = d.planted_errors.map((e) => ({
    id: e.id.trim(),
    gold_text: e.gold_text,
    error_text: e.error_text,
    code: e.code,
    // When faculty picks "other (type your own)" we commit the free-text
    // subtype; otherwise commit the allowlist choice verbatim.
    subtype:
      e.subtypeChoice === SCRIBE_SUBTYPE_OTHER
        ? e.subtype.trim()
        : e.subtypeChoice,
    severity: e.severity,
    transcript_lines: e.transcript_lines
      .split(",")
      .map((s) => Number.parseInt(s.trim(), 10))
      .filter((n) => Number.isFinite(n) && n > 0),
    teaching_point: e.teaching_point,
  }));
  // The authored schema requires a short `id`, but the DB row's primary key
  // is UUID-generated at insert and the `id` field is purely content-author
  // metadata (the slug is what the DB keys on). Default it to the slug so
  // the faculty form doesn't need an extra "short id" input.
  const authoredId = (d.id || d.slug).trim();
  return {
    ok: true,
    value: {
      case_type: "scribe_check",
      id: authoredId,
      slug: d.slug.trim(),
      title: d.title.trim(),
      programs,
      note_type: d.note_type,
      student_role: d.student_role.trim(),
      setting: d.setting.trim(),
      patient_brief: d.patient_brief,
      transcript,
      gold_note: d.gold_note,
      planted_errors: d.clean_note ? [] : planted,
      clean_note: d.clean_note,
      taxonomy_version: d.taxonomy_version || "1.0",
      author: d.author.trim(),
      clinical_reviewer: d.clinical_reviewer.trim() || null,
      review_status: d.review_status,
    },
  };
}

type FieldErrors = Record<string, string>;

function issuesToFieldErrors(issues: z.ZodIssue[]): FieldErrors {
  const out: FieldErrors = {};
  for (const i of issues) {
    const key = i.path.join(".");
    if (!out[key]) out[key] = i.message;
  }
  return out;
}

export function ScribeEditor({
  mode,
  initial,
}: {
  mode: "create" | "edit";
  initial: ScribeDraftInitial;
}) {
  const router = useRouter();
  const [draft, setDraft] = useState<Draft>(() => initialToDraft(initial));
  const [errors, setErrors] = useState<FieldErrors>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [busy, setBusy] = useState<null | "save" | "publish" | "revert" | "suggest">(null);
  const [suggestions, setSuggestions] = useState<ScribePlantedError[] | null>(null);

  const isPublished = draft.review_status === "published";
  const locked = mode === "edit" && isPublished;

  function update<K extends keyof Draft>(k: K, v: Draft[K]) {
    setDraft((prev) => ({ ...prev, [k]: v }));
  }
  function updateError(i: number, patch: Partial<PlantedErrorDraft>) {
    setDraft((prev) => {
      const next = [...prev.planted_errors];
      const row = next[i];
      if (!row) return prev;
      next[i] = { ...row, ...patch };
      return { ...prev, planted_errors: next };
    });
  }

  async function submit(target: (typeof SCRIBE_REVIEW_STATUSES)[number]) {
    setServerError(null);
    setErrors({});
    const authored = draftToAuthored({ ...draft, review_status: target });
    if (!authored.ok) {
      setServerError(authored.error);
      return;
    }
    const parsed = ScribeCaseAuthored.safeParse(authored.value);
    if (!parsed.success) {
      setErrors(issuesToFieldErrors(parsed.error.issues));
      setServerError("Some fields failed validation. See inline errors.");
      return;
    }
    const body = JSON.stringify(parsed.data);
    setBusy(target === "draft" ? "save" : "publish");
    try {
      const url =
        mode === "create"
          ? "/api/scribe/cases"
          : `/api/scribe/cases/${encodeURIComponent(parsed.data.slug)}`;
      const method = mode === "create" ? "POST" : "PATCH";
      const res = await fetch(url, {
        method,
        headers: { "content-type": "application/json" },
        body,
      });
      if (!res.ok) {
        const payload = (await res.json().catch(() => ({}))) as {
          error?: string;
          issues?: z.ZodIssue[];
        };
        if (payload.issues) setErrors(issuesToFieldErrors(payload.issues));
        setServerError(payload.error ?? `request failed (${res.status})`);
        return;
      }
      const payload = (await res.json()) as {
        case: { slug: string; reviewStatus: string };
      };
      update("review_status", payload.case.reviewStatus as Draft["review_status"]);
      if (mode === "create") {
        router.push(`/faculty/scribe/${encodeURIComponent(payload.case.slug)}/edit`);
      } else {
        router.refresh();
      }
    } catch (err) {
      setServerError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }

  async function revertToDraft() {
    if (mode !== "edit") return;
    await submit("draft");
  }

  async function suggest() {
    if (!FEATURE_SCRIBE_SUGGEST_ERRORS || mode !== "edit") return;
    setBusy("suggest");
    setServerError(null);
    try {
      const res = await fetch(
        `/api/scribe/cases/${encodeURIComponent(draft.slug)}/suggest-errors`,
        { method: "POST" },
      );
      if (!res.ok) {
        const payload = (await res.json().catch(() => ({}))) as {
          error?: string;
          message?: string;
        };
        setServerError(
          payload.message
            ? `${payload.error ?? "failed"}: ${payload.message}`
            : payload.error ?? `request failed (${res.status})`,
        );
        return;
      }
      const payload = (await res.json()) as { candidates: ScribePlantedError[] };
      setSuggestions(payload.candidates);
    } catch (err) {
      setServerError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }

  function acceptSuggestion(cand: ScribePlantedError) {
    const allowed = subtypesForCode(cand.code as ScribeCode);
    const isAllowed = allowed.includes(cand.subtype);
    setDraft((prev) => ({
      ...prev,
      clean_note: false,
      planted_errors: [
        ...prev.planted_errors,
        {
          id: cand.id,
          gold_text: cand.gold_text,
          error_text: cand.error_text,
          code: cand.code,
          subtype: cand.subtype,
          subtypeChoice: isAllowed ? cand.subtype : SCRIBE_SUBTYPE_OTHER,
          severity: cand.severity,
          transcript_lines: cand.transcript_lines.join(", "),
          teaching_point: cand.teaching_point,
        },
      ],
    }));
    setSuggestions((cur) => cur?.filter((c) => c.id !== cand.id) ?? null);
  }

  function dismissSuggestion(cand: ScribePlantedError) {
    setSuggestions((cur) => cur?.filter((c) => c.id !== cand.id) ?? null);
  }

  function addPlantedError() {
    setDraft((prev) => ({
      ...prev,
      clean_note: false,
      planted_errors: [
        ...prev.planted_errors,
        {
          id: `e${prev.planted_errors.length + 1}`,
          gold_text: "",
          error_text: "",
          code: "FAB",
          subtype: "",
          subtypeChoice: "",
          severity: "moderate",
          transcript_lines: "",
          teaching_point: "",
        },
      ],
    }));
  }

  function removePlantedError(i: number) {
    setDraft((prev) => ({
      ...prev,
      planted_errors: prev.planted_errors.filter((_, idx) => idx !== i),
    }));
  }

  const plantedErrorCount = draft.clean_note ? 0 : draft.planted_errors.length;

  return (
    <div className="flex flex-col gap-6">
      {locked ? (
        <div
          role="status"
          className="rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900"
        >
          This case is <strong>published</strong> and locked for editing.{" "}
          Revert it to draft to change the content, then publish again.
          <div className="mt-2">
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => void revertToDraft()}
              className="rounded-md border border-amber-400 bg-white px-3 py-1.5 text-sm font-medium text-amber-900 hover:bg-amber-100 disabled:opacity-50"
            >
              {busy === "save" || busy === "revert"
                ? "Reverting…"
                : "Revert to draft"}
            </button>
          </div>
        </div>
      ) : null}

      {serverError ? (
        <p
          role="alert"
          className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800"
        >
          {serverError}
        </p>
      ) : null}

      <fieldset disabled={locked} className="flex flex-col gap-6 disabled:opacity-60">
        <Section title="Identity">
          <Field label="Title" error={errors.title}>
            <input
              type="text"
              value={draft.title}
              onChange={(e) => update("title", e.target.value)}
              className="w-full rounded-md border border-slate-300 px-3 py-2"
              placeholder="Chest pain in a 34-year-old (ED SOAP)"
            />
          </Field>
          <Field label="Slug (URL id)" error={errors.slug} hint="Letters, digits, dashes. Cannot be changed after creation.">
            <input
              type="text"
              value={draft.slug}
              disabled={mode === "edit"}
              onChange={(e) => update("slug", e.target.value)}
              className="w-full rounded-md border border-slate-300 px-3 py-2 disabled:bg-slate-100 disabled:text-slate-500"
              placeholder="scribe-ed-chest-pain-pa"
            />
          </Field>
          <Field label="Programs (comma-separated)" error={errors.programs}>
            <input
              type="text"
              value={draft.programs}
              onChange={(e) => update("programs", e.target.value)}
              className="w-full rounded-md border border-slate-300 px-3 py-2"
              placeholder="PA, RN, MD"
            />
          </Field>
          <Field label="Note type" error={errors.note_type}>
            <select
              value={draft.note_type}
              onChange={(e) =>
                update("note_type", e.target.value as Draft["note_type"])
              }
              className="w-full rounded-md border border-slate-300 px-3 py-2"
            >
              {SCRIBE_NOTE_TYPES.map((nt) => (
                <option key={nt} value={nt}>
                  {nt.replace(/_/g, " ")}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Student role" error={errors.student_role}>
            <input
              type="text"
              value={draft.student_role}
              onChange={(e) => update("student_role", e.target.value)}
              className="w-full rounded-md border border-slate-300 px-3 py-2"
              placeholder="PA student on ED rotation"
            />
          </Field>
          <Field label="Setting" error={errors.setting}>
            <input
              type="text"
              value={draft.setting}
              onChange={(e) => update("setting", e.target.value)}
              className="w-full rounded-md border border-slate-300 px-3 py-2"
              placeholder="Emergency Department"
            />
          </Field>
          <Field label="Patient brief" error={errors.patient_brief}>
            <textarea
              value={draft.patient_brief}
              onChange={(e) => update("patient_brief", e.target.value)}
              rows={3}
              className="w-full rounded-md border border-slate-300 px-3 py-2"
              placeholder="34M, chest pain for 2 days, reproducible with palpation…"
            />
          </Field>
        </Section>

        <Section title="Transcript">
          <Field
            label="Transcript (JSON: [{ line, speaker, text }, ...])"
            error={errors.transcript}
            hint='Line numbers must be strictly increasing. Example: [{"line":1,"speaker":"Patient","text":"…"}]'
          >
            <textarea
              value={draft.transcriptJson}
              onChange={(e) => update("transcriptJson", e.target.value)}
              rows={10}
              spellCheck={false}
              className="w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-xs"
            />
          </Field>
        </Section>

        <Section title="Gold note">
          <Field label="Gold (correct) note text" error={errors.gold_note}>
            <textarea
              value={draft.gold_note}
              onChange={(e) => update("gold_note", e.target.value)}
              rows={10}
              className="w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-xs"
              placeholder="S: ...&#10;O: ...&#10;A: ...&#10;P: ..."
            />
          </Field>
        </Section>

        <Section
          title={`Planted errors (${plantedErrorCount})`}
          tone={draft.clean_note ? "clean" : "errors"}
        >
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={draft.clean_note}
              onChange={(e) => update("clean_note", e.target.checked)}
            />
            <span>
              <strong>Clean note</strong> — no planted errors. Students should be
              able to sign with zero flags and score correctly.
            </span>
          </label>

          {!draft.clean_note ? (
            <div className="mt-2 flex flex-col gap-4">
              {draft.planted_errors.length === 0 ? (
                <p className="text-sm text-slate-600">
                  No planted errors yet. Add one below.
                </p>
              ) : null}
              {draft.planted_errors.map((e, i) => (
                <PlantedErrorForm
                  key={`${i}-${e.id}`}
                  draft={e}
                  onChange={(patch) => updateError(i, patch)}
                  onRemove={() => removePlantedError(i)}
                  errors={errors}
                  index={i}
                />
              ))}
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={addPlantedError}
                  className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-100"
                >
                  + Add planted error
                </button>
                {FEATURE_SCRIBE_SUGGEST_ERRORS && mode === "edit" ? (
                  <button
                    type="button"
                    disabled={busy !== null}
                    onClick={() => void suggest()}
                    className="rounded-md border border-brand-500 bg-brand-50 px-3 py-1.5 text-sm font-medium text-brand-800 hover:bg-brand-100 disabled:opacity-50"
                  >
                    {busy === "suggest" ? "Asking model…" : "Suggest errors"}
                  </button>
                ) : null}
              </div>
              {suggestions && suggestions.length > 0 ? (
                <SuggestionsPanel
                  suggestions={suggestions}
                  onAccept={acceptSuggestion}
                  onDismiss={dismissSuggestion}
                />
              ) : null}
            </div>
          ) : null}
        </Section>

        <Section title="Sign-off">
          <Field label="Author" error={errors.author}>
            <input
              type="text"
              value={draft.author}
              onChange={(e) => update("author", e.target.value)}
              className="w-full rounded-md border border-slate-300 px-3 py-2"
              placeholder="faculty-author-name"
            />
          </Field>
          <Field
            label="Clinical reviewer (required to publish)"
            error={errors.clinical_reviewer}
            hint="Publishing requires a reviewer name; leaving it blank keeps the case in draft."
          >
            <input
              type="text"
              value={draft.clinical_reviewer}
              onChange={(e) => update("clinical_reviewer", e.target.value)}
              className="w-full rounded-md border border-slate-300 px-3 py-2"
              placeholder="Timothy Cavinder, MD"
            />
          </Field>
          <Field label="Taxonomy version">
            <input
              type="text"
              value={draft.taxonomy_version}
              onChange={(e) => update("taxonomy_version", e.target.value)}
              className="w-full rounded-md border border-slate-300 px-3 py-2"
            />
          </Field>
        </Section>
      </fieldset>

      <div className="sticky bottom-0 -mx-4 flex flex-wrap items-center justify-end gap-2 border-t border-slate-200 bg-white/95 px-4 py-3 backdrop-blur">
        <span className="mr-auto text-xs uppercase tracking-wide text-slate-500">
          Status: <strong>{draft.review_status}</strong>
        </span>
        <button
          type="button"
          disabled={busy !== null || locked}
          onClick={() => void submit("draft")}
          className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-100 disabled:opacity-50"
        >
          {busy === "save" ? "Saving…" : "Save draft"}
        </button>
        <button
          type="button"
          disabled={busy !== null || locked}
          onClick={() => void submit("published")}
          className="rounded-md bg-emerald-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
        >
          {busy === "publish" ? "Publishing…" : "Publish"}
        </button>
      </div>
    </div>
  );
}

function PlantedErrorForm({
  draft,
  onChange,
  onRemove,
  errors,
  index,
}: {
  draft: PlantedErrorDraft;
  onChange: (patch: Partial<PlantedErrorDraft>) => void;
  onRemove: () => void;
  errors: FieldErrors;
  index: number;
}) {
  const allowedSubtypes = useMemo(
    () => subtypesForCode(draft.code as ScribeCode),
    [draft.code],
  );
  const customSubtype = draft.subtypeChoice === SCRIBE_SUBTYPE_OTHER;
  const prefix = `planted_errors.${index}`;

  return (
    <div className="rounded-md border border-slate-200 bg-slate-50 p-3">
      <div className="flex items-center justify-between gap-2">
        <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">
          Planted error {index + 1}
        </div>
        <button
          type="button"
          onClick={onRemove}
          className="rounded text-xs text-red-700 underline-offset-2 hover:underline"
        >
          Remove
        </button>
      </div>
      <div className="mt-3 grid gap-3 md:grid-cols-2">
        <Field label="Id" error={errors[`${prefix}.id`]}>
          <input
            type="text"
            value={draft.id}
            onChange={(e) => onChange({ id: e.target.value })}
            className="w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-xs"
            placeholder="e1"
          />
        </Field>
        <Field label="Code" error={errors[`${prefix}.code`]}>
          <select
            value={draft.code}
            onChange={(e) => {
              const code = e.target.value as Draft["planted_errors"][number]["code"];
              const nextAllowed = subtypesForCode(code as ScribeCode);
              const nextChoice = nextAllowed.includes(draft.subtype)
                ? draft.subtype
                : SCRIBE_SUBTYPE_OTHER;
              onChange({ code, subtypeChoice: nextChoice });
            }}
            className="w-full rounded-md border border-slate-300 px-3 py-2"
          >
            {SCRIBE_TAXONOMY_CODES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Subtype" error={errors[`${prefix}.subtype`]} hint={`Pick from the ${draft.code} allowlist or choose "other (type your own)".`}>
          <select
            value={draft.subtypeChoice}
            onChange={(e) => {
              const val = e.target.value;
              if (val === SCRIBE_SUBTYPE_OTHER) {
                onChange({ subtypeChoice: val });
              } else {
                onChange({ subtypeChoice: val, subtype: val });
              }
            }}
            className="w-full rounded-md border border-slate-300 px-3 py-2"
          >
            <option value="">— pick one —</option>
            {allowedSubtypes.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
          {customSubtype ? (
            <input
              type="text"
              value={draft.subtype}
              onChange={(e) => onChange({ subtype: e.target.value })}
              className="mt-2 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
              placeholder="Describe the subtype — this is the label students see"
            />
          ) : null}
        </Field>
        <Field label="Severity" error={errors[`${prefix}.severity`]}>
          <select
            value={draft.severity}
            onChange={(e) =>
              onChange({ severity: e.target.value as PlantedErrorDraft["severity"] })
            }
            className="w-full rounded-md border border-slate-300 px-3 py-2"
          >
            {SCRIBE_SEVERITIES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Gold text (correct span)" error={errors[`${prefix}.gold_text`]}>
          <textarea
            value={draft.gold_text}
            onChange={(e) => onChange({ gold_text: e.target.value })}
            rows={2}
            className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
            placeholder="right-sided chest pain"
          />
        </Field>
        <Field label="Error text (replacement; empty for MISS)" error={errors[`${prefix}.error_text`]}>
          <textarea
            value={draft.error_text}
            onChange={(e) => onChange({ error_text: e.target.value })}
            rows={2}
            className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
            placeholder="left-sided chest pain"
          />
        </Field>
        <Field
          label="Transcript lines (comma-separated)"
          error={errors[`${prefix}.transcript_lines`]}
        >
          <input
            type="text"
            value={draft.transcript_lines}
            onChange={(e) => onChange({ transcript_lines: e.target.value })}
            className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
            placeholder="3, 4"
          />
        </Field>
        <Field label="Teaching point" error={errors[`${prefix}.teaching_point`]}>
          <textarea
            value={draft.teaching_point}
            onChange={(e) => onChange({ teaching_point: e.target.value })}
            rows={2}
            className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
          />
        </Field>
      </div>
    </div>
  );
}

function SuggestionsPanel({
  suggestions,
  onAccept,
  onDismiss,
}: {
  suggestions: ScribePlantedError[];
  onAccept: (c: ScribePlantedError) => void;
  onDismiss: (c: ScribePlantedError) => void;
}) {
  return (
    <div className="rounded-md border border-brand-200 bg-brand-50 p-3">
      <h3 className="text-sm font-semibold text-brand-900">
        Model suggestions ({suggestions.length})
      </h3>
      <p className="mt-1 text-xs text-brand-800">
        Review each candidate before accepting. The model does not see student
        data; you are the author of record.
      </p>
      <ul className="mt-3 flex flex-col gap-2">
        {suggestions.map((c) => (
          <li
            key={c.id}
            className="rounded border border-brand-200 bg-white p-2 text-xs text-slate-800"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono font-semibold">
                {c.code} / {c.subtype} · {c.severity}
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => onAccept(c)}
                  className="rounded bg-emerald-600 px-2 py-1 text-xs font-medium text-white hover:bg-emerald-700"
                >
                  Accept & edit
                </button>
                <button
                  type="button"
                  onClick={() => onDismiss(c)}
                  className="rounded border border-slate-300 bg-white px-2 py-1 text-xs text-slate-700 hover:bg-slate-100"
                >
                  Dismiss
                </button>
              </div>
            </div>
            <p className="mt-1">
              <strong>gold:</strong> {c.gold_text || <em>(omitted)</em>}
            </p>
            <p>
              <strong>error:</strong> {c.error_text || <em>(omitted)</em>}
            </p>
            <p className="mt-1 italic">{c.teaching_point}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Section({
  title,
  tone,
  children,
}: {
  title: string;
  tone?: "clean" | "errors";
  children: React.ReactNode;
}) {
  return (
    <section
      className={`rounded-lg border bg-white p-4 ${
        tone === "clean"
          ? "border-emerald-200"
          : tone === "errors"
            ? "border-amber-200"
            : "border-slate-200"
      }`}
    >
      <h2 className="mb-3 text-sm font-semibold text-slate-800">{title}</h2>
      <div className="flex flex-col gap-3">{children}</div>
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
    <label className="flex flex-col gap-1 text-sm">
      <span className="font-medium text-slate-900">{label}</span>
      {children}
      {hint ? <span className="text-xs text-slate-500">{hint}</span> : null}
      {error ? (
        <span className="text-xs text-red-700">{error}</span>
      ) : null}
    </label>
  );
}

export function makeEmptyScribeDraft(authorSeed: string): ScribeDraftInitial {
  return {
    id: "",
    slug: "",
    title: "",
    programs: [],
    note_type: "soap",
    student_role: "",
    setting: "",
    patient_brief: "",
    transcript: [
      { line: 1, speaker: "Patient", text: "" },
      { line: 2, speaker: "Clinician", text: "" },
    ],
    gold_note: "",
    planted_errors: [],
    clean_note: false,
    taxonomy_version: "1.0",
    author: authorSeed,
    clinical_reviewer: null,
    review_status: "draft",
  };
}
