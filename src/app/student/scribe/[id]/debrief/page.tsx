import { notFound } from "next/navigation";

import { requireSession } from "@/lib/server/auth/session";
import { loadDebrief } from "@/lib/scribe/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * /student/scribe/[id]/debrief
 *
 * Renders the debrief after sign. Shows headline, per-error breakdown with
 * caught/missed/false-flag colors, and the AI feedback comment. No PII ever.
 */
export default async function ScribeDebriefPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await requireSession("student");
  const { id } = await params;
  const payload = await loadDebrief({ attemptId: id, userId: session.uid });
  if (!payload) notFound();

  const caught = payload.perErrorScores.filter((p) => p.caught).length;
  const total = payload.perErrorScores.length;
  const criticals = payload.case.plantedErrors.filter((e) => e.severity === "critical");
  const criticalsCaught = criticals.filter(
    (e) => payload.perErrorScores.find((p) => p.errorId === e.id)?.caught,
  ).length;
  const falseFlags = payload.flags.filter((f) => !f.matchedErrorId).length;

  return (
    <main className="mx-auto max-w-4xl p-4">
      <h1 className="mb-2 text-xl font-semibold">Debrief — {payload.case.title}</h1>
      <div
        className={`mb-4 rounded p-3 text-sm ${
          payload.signedWithCriticalError
            ? "bg-red-100 text-red-900"
            : "bg-green-50 text-green-900"
        }`}
      >
        {payload.signedWithCriticalError ? (
          <strong>You signed a note with a remaining critical error.</strong>
        ) : (
          <strong>No critical errors left in the signed note.</strong>
        )}
      </div>

      <section className="mb-4 grid grid-cols-2 gap-2 text-sm md:grid-cols-4">
        <Metric label="Detection" value={`${caught} / ${total}`} />
        <Metric label="Critical catch" value={`${criticalsCaught} / ${criticals.length}`} />
        <Metric label="False flags" value={String(falseFlags)} />
        <Metric label="Time to sign" value={`${payload.timeToSignSeconds}s`} />
      </section>

      <section className="mb-6 rounded border p-3">
        <h2 className="mb-2 text-sm font-semibold">Per-error breakdown</h2>
        <ul className="space-y-3 text-sm">
          {payload.case.plantedErrors.map((e) => {
            const pe = payload.perErrorScores.find((p) => p.errorId === e.id);
            const caughtFlag = pe?.caught
              ? payload.flags.find((f) => f.matchedErrorId === e.id)
              : null;
            const color = !pe
              ? "border-gray-200"
              : pe.caught
                ? "border-green-500"
                : "border-red-500";
            return (
              <li key={e.id} className={`rounded border-l-4 ${color} bg-gray-50 p-2`}>
                <div className="text-xs uppercase tracking-wide">
                  {e.code} · {e.subtype} · {e.severity}
                </div>
                <div className="mt-1 text-xs text-gray-600">
                  Evidence on transcript line {e.transcript_lines.join(", ")}.
                </div>
                <p className="mt-1">{e.teaching_point}</p>
                {caughtFlag ? (
                  <div className="mt-1 text-xs">
                    <div>
                      <strong>Your correction:</strong> &quot;{caughtFlag.correction}&quot;
                    </div>
                    {pe && (
                      <div>
                        <strong>Judge:</strong> {pe.correctionVerdict}
                        {pe.correctionRationale ? ` — ${pe.correctionRationale}` : ""}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="mt-1 text-xs text-red-700">Missed.</div>
                )}
              </li>
            );
          })}
        </ul>
      </section>

      {falseFlags > 0 && (
        <section className="mb-6 rounded border border-gray-300 p-3 text-sm">
          <h2 className="mb-2 font-semibold">False flags ({falseFlags})</h2>
          <ul className="space-y-1 text-xs text-gray-700">
            {payload.flags
              .filter((f) => !f.matchedErrorId)
              .map((f) => (
                <li key={f.id}>
                  {f.code} · {f.severity}: &quot;{f.correction}&quot;
                </li>
              ))}
          </ul>
        </section>
      )}
    </main>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded bg-gray-50 p-2">
      <div className="text-xs text-gray-500">{label}</div>
      <div className="text-lg font-semibold">{value}</div>
    </div>
  );
}
