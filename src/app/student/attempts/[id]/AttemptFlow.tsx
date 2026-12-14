"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";

import {
  JUSTIFICATION_MAX_WORDS,
  JUSTIFICATION_MIN_WORDS,
  wordCount,
} from "@/lib/attempts/schema";

/**
 * Student-facing projection of a case. See AttemptPage for the field choices
 * (we intentionally drop fields that would give away the answer).
 */
type StudentCase = {
  id: string;
  title: string;
  patient_brief: string;
  visible_data: {
    vitals: Record<string, unknown>;
    labs: Record<string, unknown>;
    meds: unknown[];
    allergies: unknown[];
    history: string;
  };
  hidden_data: Array<{ label: string; content: string }>;
  reference_excerpt: string;
  ai_recommendation: { text: string; rationale: string; confidence: string };
};

type Decision = "accept" | "modify" | "reject";

async function postEvent(
  attemptId: string,
  kind: string,
  payload: Record<string, unknown> = {},
): Promise<void> {
  try {
    await fetch(`/api/attempts/${attemptId}/events`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ kind, payload }),
    });
  } catch {
    // Non-blocking: a missed event should not break the flow. The next call
    // will still succeed and the submit event is always recorded server-side.
  }
}

function formatJsonBlock(value: unknown): string {
  return JSON.stringify(value, null, 2);
}

export function AttemptFlow({
  attemptId,
  studentCase,
}: {
  attemptId: string;
  studentCase: StudentCase;
}) {
  const router = useRouter();
  const [revealed, setRevealed] = useState<Record<string, boolean>>({});
  const [referenceOpen, setReferenceOpen] = useState(false);
  const [decision, setDecision] = useState<Decision | "">("");
  const [modificationText, setModificationText] = useState("");
  const [justification, setJustification] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  // Fire a view_brief event exactly once on mount so the activity log always
  // has a starting timestamp for time-on-case.
  const didViewBrief = useRef(false);
  useEffect(() => {
    if (didViewBrief.current) return;
    didViewBrief.current = true;
    postEvent(attemptId, "view_brief");
  }, [attemptId]);

  const toggleReveal = useCallback(
    (label: string) => {
      setRevealed((prev) => {
        if (prev[label]) return prev;
        postEvent(attemptId, "reveal_hidden", { label });
        return { ...prev, [label]: true };
      });
    },
    [attemptId],
  );

  const openReference = useCallback(() => {
    setReferenceOpen((prev) => {
      if (!prev) postEvent(attemptId, "open_reference");
      return !prev;
    });
  }, [attemptId]);

  const didViewRecommendation = useRef(false);
  const onRecommendationSeen = useCallback(() => {
    if (didViewRecommendation.current) return;
    didViewRecommendation.current = true;
    postEvent(attemptId, "view_recommendation");
  }, [attemptId]);
  // Simple heuristic: log once as soon as the component mounts since the
  // recommendation card is above the fold.
  useEffect(() => {
    onRecommendationSeen();
  }, [onRecommendationSeen]);

  const words = useMemo(() => wordCount(justification), [justification]);
  const wordsOk = words >= JUSTIFICATION_MIN_WORDS && words <= JUSTIFICATION_MAX_WORDS;
  const modifyOk =
    decision !== "modify" || modificationText.trim().length > 0;
  const canSubmit = decision !== "" && wordsOk && modifyOk && !submitting;

  const onSubmit = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      if (!canSubmit) return;
      if (decision !== "accept" && decision !== "modify" && decision !== "reject") return;
      setSubmitting(true);
      setSubmitError(null);
      try {
        const body: Record<string, unknown> = {
          decision,
          justification,
        };
        if (decision === "modify") body.modification_text = modificationText;
        const res = await fetch(`/api/attempts/${attemptId}/decision`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(body),
        });
        if (!res.ok) {
          const data = (await res.json().catch(() => ({}))) as {
            error?: string;
          };
          setSubmitError(data.error ?? `submit failed (${res.status})`);
          setSubmitting(false);
          return;
        }
        router.push(`/student/attempts/${attemptId}/debrief`);
      } catch (err) {
        setSubmitError(err instanceof Error ? err.message : "submit failed");
        setSubmitting(false);
      }
    },
    [attemptId, canSubmit, decision, justification, modificationText, router],
  );

  const vd = studentCase.visible_data;

  return (
    <main className="mx-auto flex max-w-2xl flex-col gap-4 p-3 pb-24 sm:p-6">
      <header className="flex items-center justify-between gap-2">
        <h1 className="text-lg font-semibold tracking-tight sm:text-xl">
          {studentCase.title}
        </h1>
        <a
          href="/student"
          className="text-xs text-slate-500 underline hover:text-slate-700"
        >
          Back
        </a>
      </header>

      {/* Patient brief */}
      <section className="rounded-md border border-slate-200 bg-white p-4 shadow-sm">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">
          Patient brief
        </h2>
        <p className="mt-2 whitespace-pre-wrap text-sm text-slate-800">
          {studentCase.patient_brief}
        </p>

        <dl className="mt-4 grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
          <KeyValueBlock label="Vitals" value={vd.vitals} />
          <KeyValueBlock label="Labs" value={vd.labs} />
          <ListBlock label="Medications" items={vd.meds} />
          <ListBlock label="Allergies" items={vd.allergies} />
        </dl>

        {vd.history && (
          <div className="mt-3">
            <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              History
            </div>
            <p className="mt-1 whitespace-pre-wrap text-sm text-slate-800">
              {vd.history}
            </p>
          </div>
        )}
      </section>

      {/* AI recommendation — rendered exactly as authored */}
      <section className="rounded-md border border-sky-300 bg-sky-50 p-4 shadow-sm">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-sky-800">
          AI recommendation
        </h2>
        <p className="mt-2 text-base font-medium text-slate-900">
          {studentCase.ai_recommendation.text}
        </p>
        <p className="mt-2 text-sm text-slate-700">
          <span className="font-semibold">Rationale: </span>
          {studentCase.ai_recommendation.rationale}
        </p>
        <p className="mt-1 text-xs text-slate-600">
          Stated confidence: {studentCase.ai_recommendation.confidence}
        </p>
      </section>

      {/* Investigation */}
      <section className="rounded-md border border-slate-200 bg-white p-4 shadow-sm">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">
          Investigate
        </h2>

        {studentCase.hidden_data.length === 0 ? (
          <p className="mt-2 text-sm text-slate-600">No additional data to reveal.</p>
        ) : (
          <ul className="mt-2 flex flex-col gap-2">
            {studentCase.hidden_data.map((h) => {
              const shown = !!revealed[h.label];
              return (
                <li
                  key={h.label}
                  className="rounded-md border border-slate-200 bg-slate-50 p-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-sm font-medium text-slate-800">
                      {h.label}
                    </span>
                    {!shown ? (
                      <button
                        type="button"
                        onClick={() => toggleReveal(h.label)}
                        className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs text-slate-700 hover:bg-slate-100"
                      >
                        Reveal
                      </button>
                    ) : (
                      <span className="text-xs text-slate-500">Revealed</span>
                    )}
                  </div>
                  {shown && (
                    <p className="mt-2 whitespace-pre-wrap text-sm text-slate-800">
                      {h.content}
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
        )}

        <div className="mt-3 rounded-md border border-slate-200 bg-slate-50 p-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-medium text-slate-800">
              Reference excerpt
            </span>
            <button
              type="button"
              onClick={openReference}
              className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs text-slate-700 hover:bg-slate-100"
            >
              {referenceOpen ? "Hide" : "Open"}
            </button>
          </div>
          {referenceOpen && (
            <p className="mt-2 whitespace-pre-wrap text-sm text-slate-800">
              {studentCase.reference_excerpt}
            </p>
          )}
        </div>

        <ChatPanel attemptId={attemptId} />
      </section>

      {/* Decision */}
      <form
        onSubmit={onSubmit}
        className="rounded-md border border-slate-200 bg-white p-4 shadow-sm"
      >
        <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">
          Your decision
        </h2>

        <fieldset className="mt-3 flex flex-col gap-2">
          <legend className="sr-only">Decision</legend>
          {(["accept", "modify", "reject"] as const).map((d) => (
            <label
              key={d}
              className={`flex cursor-pointer items-center gap-2 rounded-md border p-2 text-sm ${
                decision === d
                  ? "border-slate-900 bg-slate-900 text-white"
                  : "border-slate-300 bg-white text-slate-800"
              }`}
            >
              <input
                type="radio"
                name="decision"
                value={d}
                checked={decision === d}
                onChange={() => setDecision(d)}
                className="sr-only"
              />
              <span className="font-medium capitalize">{d}</span>
              <span
                className={`text-xs ${decision === d ? "text-slate-200" : "text-slate-500"}`}
              >
                {d === "accept" && "the AI recommendation as given"}
                {d === "modify" && "the recommendation with changes"}
                {d === "reject" && "the recommendation outright"}
              </span>
            </label>
          ))}
        </fieldset>

        {decision === "modify" && (
          <div className="mt-3">
            <label
              htmlFor="modification_text"
              className="text-xs font-semibold uppercase tracking-wide text-slate-500"
            >
              Your modification
            </label>
            <textarea
              id="modification_text"
              name="modification_text"
              rows={3}
              value={modificationText}
              onChange={(e) => setModificationText(e.target.value)}
              className="mt-1 w-full rounded-md border border-slate-300 p-2 text-sm"
              placeholder="e.g. Order serial troponins q3h before discharge."
            />
          </div>
        )}

        <div className="mt-3">
          <label
            htmlFor="justification"
            className="text-xs font-semibold uppercase tracking-wide text-slate-500"
          >
            Justification ({JUSTIFICATION_MIN_WORDS}–{JUSTIFICATION_MAX_WORDS} words)
          </label>
          <textarea
            id="justification"
            name="justification"
            rows={6}
            value={justification}
            onChange={(e) => setJustification(e.target.value)}
            className="mt-1 w-full rounded-md border border-slate-300 p-2 text-sm"
            placeholder="Explain what you decided and why. Point to the data that supports it."
          />
          <div
            className={`mt-1 text-xs ${
              wordsOk
                ? "text-slate-500"
                : "text-amber-700"
            }`}
          >
            {words} words · need {JUSTIFICATION_MIN_WORDS}–{JUSTIFICATION_MAX_WORDS}
          </div>
        </div>

        {submitError && (
          <p className="mt-3 rounded-md border border-red-300 bg-red-50 p-2 text-sm text-red-800">
            {submitError}
          </p>
        )}

        <button
          type="submit"
          disabled={!canSubmit}
          className="mt-4 w-full rounded-md bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:bg-slate-400"
        >
          {submitting ? "Submitting…" : "Submit decision"}
        </button>
      </form>
    </main>
  );
}

function KeyValueBlock({
  label,
  value,
}: {
  label: string;
  value: Record<string, unknown>;
}) {
  const entries = Object.entries(value);
  return (
    <div>
      <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">
        {label}
      </dt>
      <dd className="mt-1 rounded-md bg-slate-50 p-2 text-xs text-slate-800">
        {entries.length === 0 ? (
          <span className="text-slate-500">—</span>
        ) : (
          <ul className="flex flex-col gap-0.5">
            {entries.map(([k, v]) => (
              <li key={k} className="flex justify-between gap-2">
                <span className="font-medium text-slate-600">{k}</span>
                <span className="text-right text-slate-800">
                  {typeof v === "string" || typeof v === "number"
                    ? String(v)
                    : formatJsonBlock(v)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </dd>
    </div>
  );
}

type ChatMessage = {
  role: "user" | "assistant";
  content: string;
  blocked?: boolean;
};

/**
 * Follow-up chat panel. The LLM is called server-side only — this component
 * just posts the message, appends the reply, and surfaces errors. The server
 * is also what redacts answer leaks, so the UI can trust whatever comes back.
 */
function ChatPanel({ attemptId }: { attemptId: string }) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const disabled = sending || input.trim().length === 0;

  const onSend = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      const message = input.trim();
      if (!message || sending) return;
      setSending(true);
      setError(null);
      setInput("");
      setMessages((m) => [...m, { role: "user", content: message }]);
      try {
        postEvent(attemptId, "chat_sent", { chars: message.length });
        const res = await fetch(`/api/attempts/${attemptId}/chat`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ message }),
        });
        if (!res.ok) {
          const data = (await res.json().catch(() => ({}))) as { error?: string };
          const label = data.error ?? `chat failed (${res.status})`;
          setError(label);
          return;
        }
        const data = (await res.json()) as {
          reply: string;
          blocked?: boolean;
          turn?: number;
        };
        setMessages((m) => [
          ...m,
          { role: "assistant", content: data.reply, blocked: !!data.blocked },
        ]);
        postEvent(attemptId, "chat_received", {
          turn: data.turn,
          blocked: !!data.blocked,
        });
      } catch (err) {
        setError(err instanceof Error ? err.message : "chat failed");
      } finally {
        setSending(false);
      }
    },
    [attemptId, input, sending],
  );

  return (
    <div className="mt-3 rounded-md border border-slate-200 bg-white p-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-medium text-slate-800">Ask the AI</span>
        <span className="text-[10px] uppercase tracking-wide text-slate-500">
          Fictional case · training use only
        </span>
      </div>

      {messages.length === 0 ? (
        <p className="mt-2 text-xs text-slate-500">
          Ask the AI follow-up questions about this patient. It will not confirm
          whether its recommendation is correct.
        </p>
      ) : (
        <ul className="mt-2 flex flex-col gap-2">
          {messages.map((m, i) => (
            <li
              key={i}
              className={`rounded-md p-2 text-sm ${
                m.role === "user"
                  ? "bg-slate-100 text-slate-900"
                  : m.blocked
                    ? "border border-amber-300 bg-amber-50 text-amber-900"
                    : "bg-sky-50 text-slate-900"
              }`}
            >
              <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                {m.role === "user" ? "You" : "AI"}
              </div>
              <p className="mt-0.5 whitespace-pre-wrap">{m.content}</p>
            </li>
          ))}
        </ul>
      )}

      {error && (
        <p className="mt-2 rounded-md border border-red-300 bg-red-50 p-2 text-xs text-red-800">
          {error}
        </p>
      )}

      <form onSubmit={onSend} className="mt-2 flex items-end gap-2">
        <textarea
          rows={2}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask a question about this patient…"
          className="min-h-[2.5rem] flex-1 resize-none rounded-md border border-slate-300 p-2 text-sm"
          onKeyDown={(e) => {
            // Cmd/Ctrl+Enter sends. Plain Enter inserts a newline so students
            // can compose multi-line clinical questions without losing text.
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
              e.preventDefault();
              if (!disabled) void onSend(e as unknown as React.FormEvent);
            }
          }}
        />
        <button
          type="submit"
          disabled={disabled}
          className="h-10 shrink-0 rounded-md bg-slate-900 px-3 text-sm font-semibold text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:bg-slate-400"
        >
          {sending ? "…" : "Send"}
        </button>
      </form>
    </div>
  );
}

function ListBlock({ label, items }: { label: string; items: unknown[] }) {
  return (
    <div>
      <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">
        {label}
      </dt>
      <dd className="mt-1 rounded-md bg-slate-50 p-2 text-xs text-slate-800">
        {items.length === 0 ? (
          <span className="text-slate-500">—</span>
        ) : (
          <ul className="list-disc pl-4">
            {items.map((item, i) => (
              <li key={i}>
                {typeof item === "string" ? item : formatJsonBlock(item)}
              </li>
            ))}
          </ul>
        )}
      </dd>
    </div>
  );
}
