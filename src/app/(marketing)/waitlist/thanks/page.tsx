import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "You're on the list — AI Second Opinion",
  robots: { index: false, follow: false },
};

interface Props {
  searchParams: Promise<{ email?: string }>;
}

export default async function WaitlistThanksPage({ searchParams }: Props) {
  const { email } = await searchParams;

  return (
    <main className="page page-md">
      <section className="flex flex-col gap-5 pt-6 sm:pt-10">
        <h1 className="font-serif text-3xl font-semibold tracking-tight text-ink-900 sm:text-4xl">
          You&apos;re on the list.
        </h1>
        <p className="prose-reading max-w-xl">
          We&apos;ll email you{email ? ` at ${email}` : ""} when faculty
          previews / student self-serve is ready in Summer 2027. If you&apos;re
          faculty and want to chat about the Spring 2027 pilot or your Fall 2027
          syllabus, reply to the confirmation email directly — a real person
          reads replies.
        </p>
        <div className="flex flex-wrap gap-3">
          <Link href="/" className="btn btn-secondary">
            Back to home
          </Link>
        </div>
      </section>

      <p className="mt-10 text-xs text-ink-500">
        Fictional cases for education only. Not for clinical use.
      </p>
    </main>
  );
}
