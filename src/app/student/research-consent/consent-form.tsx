"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

export function ConsentForm({ courseId }: { courseId: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function submit(consented: boolean) {
    setError(null);
    startTransition(async () => {
      const res = await fetch("/api/research/consent", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ courseId, consented }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        setError(body.error ?? "Could not save your decision. Please try again.");
        return;
      }
      router.push(`/student?joined=${courseId}`);
      router.refresh();
    });
  }

  return (
    <div className="mt-5 flex flex-wrap gap-2">
      <button
        type="button"
        disabled={pending}
        onClick={() => submit(true)}
        className="btn btn-primary"
      >
        {pending ? "Saving…" : "I consent"}
      </button>
      <button
        type="button"
        disabled={pending}
        onClick={() => submit(false)}
        className="btn btn-secondary"
      >
        No, exclude me from the study
      </button>
      {error ? <p className="form-error">{error}</p> : null}
    </div>
  );
}
