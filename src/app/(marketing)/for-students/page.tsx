import Link from "next/link";
import type { Metadata } from "next";

export const dynamic = "force-static";

export const metadata: Metadata = {
  title: "For Students — AI Second Opinion",
  description:
    "Practice catching flawed AI advice before you use AI tools in the clinic. Each case takes 15–25 minutes.",
  alternates: { canonical: "/for-students" },
};

export default function ForStudentsPage() {
  return (
    <main className="page page-lg">
      <section className="flex flex-col gap-5 pt-6 sm:pt-10">
        <p className="eyebrow">For nursing, PA, and public-health students</p>
        <h1 className="font-serif text-3xl font-semibold tracking-tight text-ink-900 sm:text-4xl">
          Practice catching flawed AI advice.
        </h1>
        <p className="prose-reading max-w-2xl">
          Before you make real decisions with AI tools in the clinic, practice
          the skill of catching when the AI is wrong. Each case takes 15–25
          minutes. You investigate, decide, and get a debrief on what you missed
          (or caught).
        </p>
      </section>

      <section className="mt-10 grid grid-cols-1 gap-4 sm:grid-cols-2">
        <article className="card flex flex-col gap-3">
          <h2 className="section-title">In a course?</h2>
          <p className="prose-reading text-[14px] leading-6">
            If your instructor has set you up with a course, sign in with your
            .edu email to access your assigned cases.
          </p>
          <div className="pt-1">
            <Link href="/login" className="btn btn-primary">
              Sign in with your .edu email
            </Link>
          </div>
        </article>
        <article className="card flex flex-col gap-3">
          <h2 className="section-title">Want to practice on your own?</h2>
          <p className="prose-reading text-[14px] leading-6">
            Self-serve student access opens Summer 2027. Join the waitlist and
            we&apos;ll email you when it&apos;s ready.
          </p>
          <div className="pt-1">
            <Link href="/waitlist?role=student" className="btn btn-secondary">
              Join the student waitlist
            </Link>
          </div>
        </article>
      </section>

      <p className="mt-10 text-center text-xs text-ink-500">
        Fictional cases for education only. Not for clinical use.
      </p>
    </main>
  );
}
