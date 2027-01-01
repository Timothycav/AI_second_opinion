"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";

type TranscriptTurn = { line: number; speaker: string; text: string };

type StudentCase = {
  id: string;
  slug: string;
  title: string;
  noteType: string;
  studentRole: string;
  setting: string;
  patientBrief: string;
  transcript: TranscriptTurn[];
  draftText: string;
  taxonomyVersion: string;
};

type Flag = {
  id: string;
  spanStart: number;
  spanEnd: number;
  insertionAnchor: number | null;
  code: string;
  subtype: string | null;
  severity: "minor" | "moderate" | "critical";
  correction: string;
  evidenceLine: number | null;
};

const CODES = [
  { value: "FAB", label: "FAB — Fabrication" },
  { value: "OUT", label: "OUT — Outdated knowledge" },
  { value: "BIAS", label: "BIAS — Biased/stigmatizing language" },
  { value: "POP", label: "POP — Wrong population" },
  { value: "MISS", label: "MISS — Missing content" },
  { value: "ANCH", label: "ANCH — Anchoring" },
] as const;

export function ScribeFlow({
  attemptId,
  studentCase,
  draftText,
  initialFlags,
}: {
  attemptId: string;
  studentCase: StudentCase;
  draftText: string;
  initialFlags: Flag[];
}) {
  const [flags, setFlags] = useState<Flag[]>(initialFlags);
  const [selection, setSelection] = useState<{ start: number; end: number } | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [insertionAnchor, setInsertionAnchor] = useState<number | null>(null);
  const [transcriptQuery, setTranscriptQuery] = useState("");
  const [scrollComplete, setScrollComplete] = useState(false);
  const [signing, setSigning] = useState(false);
  const [confidence, setConfidence] = useState(3);
  // Phone-only tabs. AC6 in AIS-89: "works on a phone using the tabbed
  // layout". Desktop uses md:grid-cols-2 side-by-side; mobile uses these
  // tabs so the student can focus one panel at a time on a small screen.
  const [mobileTab, setMobileTab] = useState<"transcript" | "draft">("draft");
  const [error, setError] = useState<string | null>(null);
  const draftRef = useRef<HTMLDivElement | null>(null);
  const router = useRouter();
  const notedBottomRef = useRef(false);

  useEffect(() => {
    function onScroll() {
      const el = draftRef.current;
      if (!el) return;
      const done = el.scrollTop + el.clientHeight >= el.scrollHeight - 4;
      if (done && !notedBottomRef.current) {
        notedBottomRef.current = true;
        setScrollComplete(true);
        void fetch(`/api/scribe/attempts/${attemptId}/events`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ kind: "note_scrolled_to_bottom" }),
        });
      }
    }
    const el = draftRef.current;
    el?.addEventListener("scroll", onScroll);
    return () => el?.removeEventListener("scroll", onScroll);
  }, [attemptId]);

  function captureSelection() {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0 || sel.isCollapsed) return;
    const container = draftRef.current;
    if (!container) return;
    const range = sel.getRangeAt(0);
    if (!container.contains(range.commonAncestorContainer)) return;
    // Compute offsets by measuring length of text before the start / end inside
    // the draft container.
    const preStart = document.createRange();
    preStart.selectNodeContents(container);
    preStart.setEnd(range.startContainer, range.startOffset);
    const start = preStart.toString().length;
    const preEnd = document.createRange();
    preEnd.selectNodeContents(container);
    preEnd.setEnd(range.endContainer, range.endOffset);
    const end = preEnd.toString().length;
    if (end > start) {
      setSelection({ start, end });
      setInsertionAnchor(null);
      setFormOpen(true);
    }
  }

  async function saveFlag(body: {
    code: string;
    severity: Flag["severity"];
    correction: string;
    subtype?: string | null;
    evidenceLine?: number | null;
  }) {
    if (!selection && insertionAnchor == null) return;
    const payload = {
      span_start: selection?.start ?? 0,
      span_end: selection?.end ?? 0,
      insertion_anchor: insertionAnchor,
      code: body.code,
      subtype: body.subtype ?? null,
      severity: body.severity,
      correction: body.correction,
      evidence_line: body.evidenceLine ?? null,
    };
    const res = await fetch(`/api/scribe/attempts/${attemptId}/flags`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const j = await res.json().catch(() => ({}));
      setError(j.error ?? "failed to save flag");
      return;
    }
    const j = (await res.json()) as { flag_id: string };
    setFlags((prev) => [
      ...prev,
      {
        id: j.flag_id,
        spanStart: payload.span_start,
        spanEnd: payload.span_end,
        insertionAnchor: payload.insertion_anchor,
        code: payload.code,
        subtype: payload.subtype,
        severity: payload.severity,
        correction: payload.correction,
        evidenceLine: payload.evidence_line,
      },
    ]);
    setFormOpen(false);
    setSelection(null);
    setInsertionAnchor(null);
  }

  async function removeFlag(flagId: string) {
    const res = await fetch(
      `/api/scribe/attempts/${attemptId}/flags?flag_id=${encodeURIComponent(flagId)}`,
      { method: "DELETE" },
    );
    if (res.ok) setFlags((prev) => prev.filter((f) => f.id !== flagId));
  }

  async function handleSign() {
    setSigning(true);
    setError(null);
    await fetch(`/api/scribe/attempts/${attemptId}/events`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ kind: "sign_attempted" }),
    });
    const res = await fetch(`/api/scribe/attempts/${attemptId}/sign`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ confidence_rating: confidence }),
    });
    if (!res.ok) {
      const j = await res.json().catch(() => ({}));
      setError(j.error ?? "sign failed");
      setSigning(false);
      return;
    }
    router.push(`/student/scribe/${attemptId}/debrief`);
  }

  const filteredTranscript = transcriptQuery
    ? studentCase.transcript.filter((t) =>
        t.text.toLowerCase().includes(transcriptQuery.toLowerCase()),
      )
    : studentCase.transcript;

  return (
    <main className="mx-auto max-w-6xl p-4">
      <div className="mb-4 rounded bg-orange-50 p-2 text-sm text-orange-800">
        Fictional cases for education only.
      </div>
      <header className="mb-4">
        <h1 className="text-xl font-semibold">{studentCase.title}</h1>
        <p className="text-sm text-gray-600">
          {studentCase.setting} — {studentCase.studentRole}
        </p>
        <p className="mt-2 text-sm">{studentCase.patientBrief}</p>
      </header>

      <div
        role="tablist"
        aria-label="Review panels"
        className="mb-3 flex gap-2 md:hidden"
        data-testid="scribe-mobile-tabs"
      >
        <button
          type="button"
          role="tab"
          aria-selected={mobileTab === "transcript"}
          onClick={() => setMobileTab("transcript")}
          className={`flex-1 rounded border px-3 py-2 text-sm ${
            mobileTab === "transcript"
              ? "border-blue-600 bg-blue-50 font-semibold text-blue-800"
              : "border-gray-300 text-gray-700"
          }`}
        >
          Transcript
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mobileTab === "draft"}
          onClick={() => setMobileTab("draft")}
          className={`flex-1 rounded border px-3 py-2 text-sm ${
            mobileTab === "draft"
              ? "border-blue-600 bg-blue-50 font-semibold text-blue-800"
              : "border-gray-300 text-gray-700"
          }`}
        >
          AI draft
        </button>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <section
          aria-label="Transcript"
          className={`rounded border p-3 ${mobileTab === "transcript" ? "" : "hidden md:block"}`}
        >
          <div className="mb-2">
            <input
              type="search"
              value={transcriptQuery}
              onChange={(e) => {
                setTranscriptQuery(e.target.value);
                if (e.target.value) {
                  void fetch(`/api/scribe/attempts/${attemptId}/events`, {
                    method: "POST",
                    headers: { "content-type": "application/json" },
                    body: JSON.stringify({
                      kind: "transcript_search",
                      payload: { q: e.target.value.slice(0, 40) },
                    }),
                  });
                }
              }}
              placeholder="Search transcript"
              className="w-full rounded border px-2 py-1 text-sm"
            />
          </div>
          <ol className="space-y-1 text-sm">
            {filteredTranscript.map((t) => (
              <li key={t.line} className="flex gap-2">
                <span className="w-6 shrink-0 text-right text-gray-400">{t.line}</span>
                <span className="w-16 shrink-0 font-medium">{t.speaker}</span>
                <span>{t.text}</span>
              </li>
            ))}
          </ol>
        </section>

        <section
          aria-label="AI draft"
          className={`rounded border p-3 ${mobileTab === "draft" ? "" : "hidden md:block"}`}
        >
          <div className="mb-2 text-xs uppercase tracking-wide text-gray-500">
            AI-generated draft — review before signing
          </div>
          <div
            ref={draftRef}
            className="max-h-[60vh] overflow-auto whitespace-pre-wrap rounded bg-gray-50 p-2 text-sm"
            onMouseUp={captureSelection}
            onTouchEnd={captureSelection}
          >
            {draftText}
          </div>
          <div className="mt-2 flex flex-wrap gap-2 text-xs text-gray-600">
            <span>Flags: {flags.length}</span>
            <button
              type="button"
              className="text-blue-700 underline"
              onClick={() => {
                setInsertionAnchor(studentCase.transcript.length);
                setSelection(null);
                setFormOpen(true);
              }}
            >
              + Mark something missing
            </button>
          </div>
        </section>
      </div>

      {formOpen && (
        <FlagForm
          selection={selection}
          insertionAnchor={insertionAnchor}
          onCancel={() => {
            setFormOpen(false);
            setSelection(null);
          }}
          onSave={saveFlag}
        />
      )}

      <section className="mt-6 rounded border p-3">
        <h2 className="mb-2 text-sm font-semibold">Flags ({flags.length})</h2>
        {flags.length === 0 && <p className="text-xs text-gray-500">No flags yet.</p>}
        <ul className="space-y-1 text-sm">
          {flags.map((f) => (
            <li key={f.id} className="flex items-center justify-between rounded bg-gray-50 px-2 py-1">
              <div>
                <span className="mr-2 rounded bg-white px-1 text-xs font-mono">{f.code}</span>
                <span className="mr-2 text-xs uppercase">{f.severity}</span>
                <span>&quot;{f.correction}&quot;</span>
              </div>
              <button
                type="button"
                className="text-xs text-red-600 underline"
                onClick={() => removeFlag(f.id)}
              >
                remove
              </button>
            </li>
          ))}
        </ul>
      </section>

      <footer className="sticky bottom-0 mt-6 flex items-center justify-between rounded border bg-white p-3 shadow">
        <div className="text-xs text-gray-600">
          {scrollComplete ? "Note read to end" : "Scroll to end of note to enable sign"}
        </div>
        <div className="flex items-center gap-2">
          <label className="text-xs">
            Confidence (1–5){" "}
            <select
              value={confidence}
              onChange={(e) => setConfidence(Number(e.target.value))}
              className="rounded border px-1"
            >
              {[1, 2, 3, 4, 5].map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            disabled={!scrollComplete || signing}
            onClick={handleSign}
            className="rounded bg-blue-600 px-3 py-1 text-white disabled:bg-gray-300"
          >
            {signing ? "Signing..." : "Sign note"}
          </button>
        </div>
      </footer>
      {error && <div className="mt-2 rounded bg-red-50 p-2 text-sm text-red-800">{error}</div>}
    </main>
  );
}

function FlagForm({
  selection,
  insertionAnchor,
  onCancel,
  onSave,
}: {
  selection: { start: number; end: number } | null;
  insertionAnchor: number | null;
  onCancel: () => void;
  onSave: (body: {
    code: string;
    severity: Flag["severity"];
    correction: string;
    subtype?: string | null;
    evidenceLine?: number | null;
  }) => void;
}) {
  const [code, setCode] = useState<string>(insertionAnchor != null ? "MISS" : "FAB");
  const [severity, setSeverity] = useState<Flag["severity"]>("moderate");
  const [correction, setCorrection] = useState("");
  const [subtype, setSubtype] = useState("");
  const [evidence, setEvidence] = useState<string>("");
  return (
    <div className="fixed inset-0 z-10 flex items-center justify-center bg-black/30">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onSave({
            code,
            severity,
            correction,
            subtype: subtype || null,
            evidenceLine: evidence ? Number(evidence) : null,
          });
        }}
        className="w-full max-w-md rounded bg-white p-4 shadow"
      >
        <h3 className="mb-2 font-semibold">
          {insertionAnchor != null ? "Mark missing content" : "Flag selected span"}
        </h3>
        <label className="mb-2 block text-sm">
          Error type
          <select
            value={code}
            onChange={(e) => setCode(e.target.value)}
            className="mt-1 w-full rounded border px-2 py-1"
          >
            {CODES.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </select>
        </label>
        <label className="mb-2 block text-sm">
          Subtype
          <input
            type="text"
            value={subtype}
            onChange={(e) => setSubtype(e.target.value)}
            placeholder="e.g. wrong laterality"
            className="mt-1 w-full rounded border px-2 py-1"
          />
        </label>
        <div className="mb-2 flex gap-4 text-sm">
          {(["minor", "moderate", "critical"] as const).map((s) => (
            <label key={s} className="flex items-center gap-1">
              <input
                type="radio"
                name="severity"
                value={s}
                checked={severity === s}
                onChange={() => setSeverity(s)}
              />
              <span className="capitalize">{s}</span>
            </label>
          ))}
        </div>
        <label className="mb-2 block text-sm">
          Correction
          <textarea
            value={correction}
            onChange={(e) => setCorrection(e.target.value)}
            className="mt-1 w-full rounded border px-2 py-1"
            rows={2}
          />
        </label>
        <label className="mb-2 block text-sm">
          Evidence line (optional)
          <input
            type="number"
            value={evidence}
            onChange={(e) => setEvidence(e.target.value)}
            min={1}
            className="mt-1 w-full rounded border px-2 py-1"
          />
        </label>
        <div className="flex justify-end gap-2">
          <button type="button" className="rounded px-3 py-1" onClick={onCancel}>
            Cancel
          </button>
          <button type="submit" className="rounded bg-blue-600 px-3 py-1 text-white">
            Save flag
          </button>
        </div>
      </form>
    </div>
  );
}
