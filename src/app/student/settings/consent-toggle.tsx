"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

export function ConsentToggle({
  courseId,
  initialConsented,
  initialDecidedAt,
}: {
  courseId: string;
  initialConsented: boolean | null;
  initialDecidedAt: string | null;
}) {
  const router = useRouter();
  const [consented, setConsented] = useState<boolean | null>(initialConsented);
  const [decidedAt, setDecidedAt] = useState<string | null>(initialDecidedAt);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function submit(next: boolean) {
    setError(null);
    startTransition(async () => {
      const res = await fetch("/api/research/consent", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ courseId, consented: next }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        setError(body.error ?? "Could not save your decision.");
        return;
      }
      const body = (await res.json()) as { consented: boolean; decidedAt: string };
      setConsented(body.consented);
      setDecidedAt(body.decidedAt);
      router.refresh();
    });
  }

  return (
    <div className="mt-3 flex flex-wrap items-center gap-3">
      <span className="text-sm text-slate-700">
        Current:{" "}
        <span className="font-semibold">
          {consented === null ? "no decision" : consented ? "Consented" : "Declined"}
        </span>
        {decidedAt ? (
          <span className="ml-1 text-slate-500">
            (as of {new Date(decidedAt).toISOString().slice(0, 10)})
          </span>
        ) : null}
      </span>
      <button
        type="button"
        disabled={pending || consented === true}
        onClick={() => submit(true)}
        className="btn btn-primary btn-sm"
      >
        Consent
      </button>
      <button
        type="button"
        disabled={pending || consented === false}
        onClick={() => submit(false)}
        className="btn btn-secondary btn-sm"
      >
        Decline / revoke
      </button>
      {error ? <p className="form-error">{error}</p> : null}
    </div>
  );
}
