import Link from "next/link";
import type { Metadata } from "next";

export const dynamic = "force-static";

export const metadata: Metadata = {
  title: "For Faculty — AI Second Opinion",
  description:
    "Teach calibrated AI trust and measure it. Assign case sets, track over-reliance, and see per-student justification scores.",
  alternates: { canonical: "/for-faculty" },
};

export default function ForFacultyPage() {
  return (
    <main className="page page-lg">
      <section className="flex flex-col gap-5 pt-6 sm:pt-10">
        <p className="eyebrow">For BSN, DNP, PA, and MPH programs</p>
        <h1 className="font-serif text-3xl font-semibold tracking-tight text-ink-900 sm:text-4xl">
          Teach calibrated AI trust — and measure it.
        </h1>
        <p className="prose-reading max-w-2xl">
          If your students are going to use AI tools in practice (and they are),
          they need to know when to trust, when to modify, and when to override.
          AI Second Opinion gives you a structured way to teach that — and a
          dashboard that shows what&apos;s actually happening in your class.
        </p>
      </section>

      <section className="mt-10">
        <h2 className="section-title mb-4">How it works</h2>
        <ol className="flex flex-col gap-3">
          {[
            "Assign a case set to your course.",
            "Each student reads a patient brief and an AI recommendation — some correct, roughly 25–30% with a deliberately planted error.",
            "They investigate — chat with the AI, open hidden data, check references — then decide (accept, modify, or reject) and justify in writing.",
            "The debrief shows the planted error (if any), the cue they should have noticed, and scores their justification against the case rubric.",
            "Your dashboard shows over-reliance, over-rejection, detection by error type, verification rate, and mean justification score.",
          ].map((step, i) => (
            <li key={i} className="flex gap-3">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-100 text-xs font-semibold text-brand-700">
                {i + 1}
              </span>
              <p className="prose-reading text-[14px] leading-6">{step}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="mt-10 grid grid-cols-1 gap-4 sm:grid-cols-3">
        <article className="card">
          <h2 className="section-title">Measurable.</h2>
          <p className="prose-reading mt-2 text-[14px] leading-6">
            Over-reliance rate, over-rejection rate, detection rate by error
            type, verification rate, and mean justification score — per student,
            per case set.
          </p>
        </article>
        <article className="card">
          <h2 className="section-title">Structured.</h2>
          <p className="prose-reading mt-2 text-[14px] leading-6">
            Cases structured around a planted-error taxonomy for
            calibrated-trust practice: fabrication, outdated knowledge,
            demographic bias, population mismatch, missing data, anchoring, and
            sound-control cases.
          </p>
        </article>
        <article className="card">
          <h2 className="section-title">FERPA-aware.</h2>
          <p className="prose-reading mt-2 text-[14px] leading-6">
            Student names and emails are never sent to the LLM. Student data is
            treated as an education record.
          </p>
        </article>
      </section>

      <section className="mt-12 flex flex-col gap-3 rounded-lg border border-ink-200 bg-ink-50 p-5 sm:p-6">
        <p className="eyebrow">Pilot &amp; preview timeline</p>
        <h2 className="font-serif text-xl font-semibold text-ink-900">
          Spring 2027 pilot. Faculty previews open Summer 2027.
        </h2>
        <p className="prose-reading text-[14px] leading-6">
          We&apos;re running our first classroom pilot at a US nursing program
          in Spring 2027. We&apos;re building a faculty preview waitlist for
          Summer–Fall 2027 courses.
        </p>
        <div className="flex flex-wrap gap-3 pt-1">
          <Link href="/waitlist?role=faculty" className="btn btn-primary">
            Join the faculty preview waitlist
          </Link>
        </div>
      </section>

      <section className="mt-10">
        <h2 className="section-title mb-2">Who it&apos;s for</h2>
        <p className="prose-reading text-[14px] leading-6">
          BSN, DNP, PA, and MPH programs teaching informatics, clinical
          reasoning, or AI competencies. Cases are mapped to AACN Essentials and
          PAEA competencies.
        </p>
      </section>

      <section className="mt-10">
        <h2 className="section-title mb-3">Further reading</h2>
        <ul className="flex flex-col gap-2 text-[14px] leading-6">
          <li>
            <Link
              href="/learn/teaching-calibrated-ai-trust-nursing-faculty"
              className="underline hover:text-ink-800"
            >
              Teaching Calibrated AI Trust: A Framework for Nursing Faculty
            </Link>
          </li>
          <li>
            <Link
              href="/learn/mapping-ai-literacy-aacn-essentials"
              className="underline hover:text-ink-800"
            >
              Mapping AI Literacy to AACN Essentials
            </Link>
          </li>
          <li>
            <Link
              href="/learn/over-reliance-ai-clinical-reasoning"
              className="underline hover:text-ink-800"
            >
              What Over-Reliance on AI Looks Like in Clinical Reasoning
            </Link>
          </li>
        </ul>
      </section>

      <p className="mt-6 text-xs text-ink-500">
        Student data is treated as an education record. Student names and emails
        are never sent to the LLM. Case content is fictional. See our{" "}
        <Link href="/privacy" className="underline hover:text-ink-800">
          Privacy
        </Link>{" "}
        and{" "}
        <Link href="/terms" className="underline hover:text-ink-800">
          Terms
        </Link>
        .
      </p>
    </main>
  );
}
