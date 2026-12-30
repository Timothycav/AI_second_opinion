import type { Metadata } from "next";
import Link from "next/link";

import { PublicFooter } from "@/app/_components/PublicFooter";
import { PublicNav } from "@/app/_components/PublicNav";
import { SITE_URL } from "@/lib/learn/site";
import {
  TAXONOMY_PUBLISHED,
  TAXONOMY_SHORT_NAME,
  TAXONOMY_VERSION,
} from "@config/taxonomy";

export const dynamic = "force-static";
export const runtime = "nodejs";

export const metadata: Metadata = {
  title: "About — AI Second Opinion",
  description:
    "AI Second Opinion trains health-professions students to evaluate AI-generated clinical recommendations. Every case is built on the Second Opinion Taxonomy.",
  alternates: { canonical: `${SITE_URL}/about` },
};

export default function AboutPage() {
  return (
    <div className="min-h-screen bg-white">
      <PublicNav active="/about" />

      <main className="page page-md pb-16">
        <header className="page-header">
          <div>
            <span className="eyebrow">About</span>
            <h1 className="page-title">AI Second Opinion</h1>
          </div>
        </header>

        <section className="card">
          <h2 className="section-title">Mission</h2>
          <p className="mt-2 text-sm leading-7 text-ink-800">
            AI Second Opinion trains health-professions students to evaluate
            AI-generated clinical recommendations. Students work through
            fictional cases where an AI assistant has produced a confident
            answer; their job is to investigate, decide whether to accept,
            modify or reject the recommendation, and justify their reasoning.
            Faculty build case sets, assign them, and see where their students
            over-rely on AI, over-reject it, or skip the verification step.
          </p>
          <p className="mt-3 text-xs text-ink-500">
            Fictional cases for education only. Not for clinical use.
          </p>
        </section>

        <section className="card">
          <h2 className="section-title">The Second Opinion Taxonomy</h2>
          <p className="mt-2 text-sm leading-7 text-ink-800">
            Every case in AI Second Opinion is tagged under the{" "}
            {TAXONOMY_SHORT_NAME} — six failure modes of clinical AI plus a
            control category for correct recommendations. Students learn the
            taxonomy by example; faculty use it to compare detection rates
            across error types. The taxonomy is open and licensed under
            CC&nbsp;BY&nbsp;4.0 for use in other courses, programs and
            research.
          </p>
          <p className="mt-3 text-sm text-ink-700">
            Version {TAXONOMY_VERSION}, published {TAXONOMY_PUBLISHED}.{" "}
            <Link
              href="/taxonomy"
              className="font-medium text-brand-700 hover:text-brand-800"
            >
              Read the taxonomy →
            </Link>
          </p>
        </section>
      </main>

      <PublicFooter />
    </div>
  );
}
