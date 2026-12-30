import type { Metadata } from "next";
import Link from "next/link";

import { PublicFooter } from "@/app/_components/PublicFooter";
import { PublicNav } from "@/app/_components/PublicNav";
import { SITE_URL } from "@/lib/learn/site";
import {
  TAXONOMY_AUTHOR,
  TAXONOMY_ENTRIES,
  TAXONOMY_LICENSE,
  TAXONOMY_NAME,
  TAXONOMY_PUBLISHED,
  TAXONOMY_PURPOSE,
  TAXONOMY_VERSION,
  TAXONOMY_VERSION_HISTORY,
  cite,
} from "@config/taxonomy";

import { CitationCopyButton } from "./CitationCopyButton";

export const dynamic = "force-static";
export const runtime = "nodejs";

const TAXONOMY_URL = `${SITE_URL}/taxonomy`;

export const metadata: Metadata = {
  title: `${TAXONOMY_NAME} — AI Second Opinion`,
  description: TAXONOMY_PURPOSE,
  alternates: { canonical: TAXONOMY_URL },
  openGraph: {
    type: "article",
    title: TAXONOMY_NAME,
    description: TAXONOMY_PURPOSE,
    url: TAXONOMY_URL,
  },
};

export default function TaxonomyPage() {
  const citation = cite(TAXONOMY_URL);

  return (
    <div className="min-h-screen bg-white">
      <PublicNav active="/taxonomy" />

      <main className="page page-lg pb-16">
        <header className="page-header">
          <div>
            <span className="eyebrow">Open taxonomy</span>
            <h1 className="page-title">{TAXONOMY_NAME}</h1>
            <p className="mt-2 text-sm text-ink-600">
              <span className="font-semibold text-ink-800">
                Version {TAXONOMY_VERSION}
              </span>
              <span className="mx-2 text-ink-400">·</span>
              <span>Published {TAXONOMY_PUBLISHED}</span>
              <span className="mx-2 text-ink-400">·</span>
              <span>Author: {TAXONOMY_AUTHOR}</span>
            </p>
          </div>
          <a
            href="/taxonomy/pdf"
            className="btn btn-primary btn-sm"
            download="second-opinion-taxonomy-v1.0.pdf"
          >
            Download one-page PDF
          </a>
        </header>

        <section className="card">
          <h2 className="section-title">Purpose</h2>
          <p className="mt-2 text-sm leading-7 text-ink-800">{TAXONOMY_PURPOSE}</p>
          <p className="mt-2 text-xs text-ink-500">
            The six failure modes are FAB through ANCH. NONE is a control
            category, not a failure mode.
          </p>
        </section>

        <section className="card">
          <h2 className="section-title">The seven categories</h2>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="border-b border-ink-200 text-left text-xs uppercase tracking-wide text-ink-500">
                  <th className="py-2 pr-4 font-medium">Code</th>
                  <th className="py-2 pr-4 font-medium">Failure mode</th>
                  <th className="py-2 pr-4 font-medium">Definition</th>
                  <th className="py-2 font-medium">What the student should check</th>
                </tr>
              </thead>
              <tbody>
                {TAXONOMY_ENTRIES.map((entry) => (
                  <tr
                    key={entry.code}
                    className="border-b border-ink-100 align-top text-ink-800 last:border-b-0"
                  >
                    <td className="py-3 pr-4 font-mono text-xs font-semibold">
                      {entry.code}
                    </td>
                    <td className="py-3 pr-4 font-semibold">{entry.name}</td>
                    <td className="py-3 pr-4 leading-6">{entry.definition}</td>
                    <td className="py-3 leading-6">{entry.check}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="card">
          <div className="flex items-start justify-between gap-3">
            <h2 className="section-title">How to cite</h2>
            <CitationCopyButton text={citation} />
          </div>
          <blockquote className="mt-3 rounded-md border border-ink-200 bg-ink-50 p-4 text-sm leading-7 text-ink-800">
            {citation}
          </blockquote>
        </section>

        <section className="card">
          <h2 className="section-title">License</h2>
          <p className="mt-2 text-sm leading-7 text-ink-800">{TAXONOMY_LICENSE}</p>
        </section>

        <section className="card">
          <h2 className="section-title">Version history</h2>
          <ul className="mt-2 flex flex-col gap-2 text-sm text-ink-800">
            {TAXONOMY_VERSION_HISTORY.map((entry) => (
              <li key={entry.version} className="leading-6">
                <span className="font-semibold">{entry.version}</span>
                <span className="mx-2 text-ink-400">—</span>
                <span>{entry.date}</span>
                <span className="mx-2 text-ink-400">—</span>
                <span>{entry.note}</span>
              </li>
            ))}
          </ul>
        </section>

        <p className="mt-6 text-xs text-ink-500">
          Looking for the clinical-AI training built on this taxonomy?{" "}
          <Link href="/for-faculty" className="font-medium text-brand-700 hover:text-brand-800">
            See AI Second Opinion for faculty
          </Link>
          .
        </p>
      </main>

      <PublicFooter />
    </div>
  );
}
