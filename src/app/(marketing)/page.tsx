import Link from "next/link";
import type { Metadata } from "next";

export const dynamic = "force-static";

export const metadata: Metadata = {
  title: "AI Second Opinion — Teach students to catch flawed AI advice",
  description:
    "Structured practice evaluating AI-generated clinical recommendations for nursing, PA, and public-health students. Measurable. Structured. FERPA-aware.",
  alternates: { canonical: "/" },
  openGraph: {
    title: "AI Second Opinion",
    description:
      "Structured practice evaluating AI-generated clinical recommendations.",
    url: "/",
    type: "website",
  },
};

export default function HomePage() {
  return (
    <main className="page page-lg">
      <section className="flex flex-col gap-5 pt-6 sm:pt-10">
        <p className="eyebrow">For nursing, PA, and public-health programs</p>
        <h1 className="font-serif text-3xl font-semibold tracking-tight text-ink-900 sm:text-4xl">
          Your students will use AI in the clinic. Here&apos;s where they learn
          to catch when it&apos;s wrong.
        </h1>
        <p className="prose-reading max-w-2xl">
          AI Second Opinion gives nursing, PA, and public-health students
          structured practice evaluating AI-generated clinical recommendations —
          some sound, some with deliberately planted errors. They investigate,
          decide, and justify their reasoning. You see the pattern.
        </p>
        <div className="flex flex-wrap gap-3">
          <Link href="/login" className="btn btn-primary">
            Faculty — sign in with your .edu email
          </Link>
          <Link href="/for-faculty" className="btn btn-secondary">
            See how it works
          </Link>
        </div>
      </section>

      <section className="mt-10 grid grid-cols-1 gap-4 sm:grid-cols-3">
        <article className="card">
          <h2 className="section-title">Measurable.</h2>
          <p className="prose-reading mt-2 text-[14px] leading-6">
            Dashboard shows over-reliance rate, over-rejection rate, detection
            rate by error type, verification rate, and mean justification
            score — per student, per case set.
          </p>
        </article>
        <article className="card">
          <h2 className="section-title">Structured.</h2>
          <p className="prose-reading mt-2 text-[14px] leading-6">
            Cases built around a planted-error taxonomy (fabrication, outdated
            knowledge, demographic bias, population mismatch, missing data,
            anchoring, and sound-control cases).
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
        <p className="eyebrow">What to expect</p>
        <h2 className="font-serif text-xl font-semibold text-ink-900">
          Open to faculty now. Spring 2027 classroom pilot underway.
        </h2>
        <p className="prose-reading text-[14px] leading-6">
          Any faculty member at an accredited health-professions program can
          sign in with a .edu email and start building a course today. Students
          join through a course invite from their instructor.
        </p>
        <div className="flex flex-wrap gap-3 pt-1">
          <Link href="/login" className="btn btn-primary">
            Get started — sign in
          </Link>
          <Link href="/for-students" className="btn btn-ghost">
            Student? See how it works →
          </Link>
        </div>
      </section>

      <p className="mt-10 text-center text-xs text-ink-500">
        Fictional cases for education only. Not for clinical use.
      </p>
    </main>
  );
}
