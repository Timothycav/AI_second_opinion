"use client";

import { useState, useTransition } from "react";

export function CourseExportButton({
  courseId,
  consentedCount,
}: {
  courseId: string;
  consentedCount: number;
}) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function download() {
    setError(null);
    startTransition(async () => {
      const res = await fetch(
        `/api/faculty/research/export?courseId=${encodeURIComponent(courseId)}`,
      );
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        setError(body.error ?? "Export failed.");
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      const cd = res.headers.get("content-disposition") ?? "";
      const match = /filename="([^"]+)"/.exec(cd);
      a.download = match?.[1] ?? "research-export.zip";
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    });
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <button
        type="button"
        onClick={download}
        disabled={pending || consentedCount === 0}
        className="btn btn-primary btn-sm"
      >
        {pending ? "Preparing…" : "Export ZIP"}
      </button>
      {consentedCount === 0 ? (
        <p className="text-xs text-slate-500">No consented students yet.</p>
      ) : null}
      {error ? <p className="form-error text-right">{error}</p> : null}
    </div>
  );
}
