import Link from "next/link";
import type { Metadata } from "next";

import { listArticles } from "@/lib/learn/content";
import { SITE_URL } from "@/lib/learn/site";

export const dynamic = "force-static";

export const metadata: Metadata = {
  title: "Learn — AI Second Opinion",
  description:
    "Pillar articles on AI literacy for nursing, pharmacy, and allied health education.",
  alternates: { canonical: `${SITE_URL}/learn` },
  openGraph: {
    title: "Learn — AI Second Opinion",
    description:
      "Pillar articles on AI literacy for nursing, pharmacy, and allied health education.",
    url: `${SITE_URL}/learn`,
    type: "website",
  },
};

function formatDate(iso: string): string {
  const date = new Date(`${iso}T00:00:00Z`);
  return date.toLocaleDateString("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  });
}

export default async function LearnIndexPage() {
  const articles = await listArticles();

  return (
    <main className="page page-lg">
      <header className="page-header">
        <div>
          <p className="eyebrow">Learn</p>
          <h1 className="page-title">AI literacy for health-professions educators</h1>
          <p className="page-subtitle max-w-prose">
            Short, practical articles on how students learn to evaluate
            AI-generated clinical recommendations — and how to teach it.
          </p>
        </div>
      </header>

      {articles.length === 0 ? (
        <div className="card-dashed">
          No articles published yet. Check back soon.
        </div>
      ) : (
        <ul className="flex flex-col gap-4">
          {articles.map(({ frontmatter }) => (
            <li key={frontmatter.slug}>
              <Link
                href={`/learn/${frontmatter.slug}`}
                className="card-interactive block"
              >
                <article className="flex flex-col gap-2">
                  <h2 className="font-serif text-xl font-semibold text-ink-900">
                    {frontmatter.title}
                  </h2>
                  <p className="text-sm text-ink-700">
                    {frontmatter.description}
                  </p>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-ink-500">
                    <time dateTime={frontmatter.published}>
                      {formatDate(frontmatter.published)}
                    </time>
                    {frontmatter.tags.length > 0 ? (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="flex flex-wrap gap-1">
                          {frontmatter.tags.map((tag) => (
                            <span key={tag} className="badge-neutral">
                              {tag}
                            </span>
                          ))}
                        </span>
                      </>
                    ) : null}
                  </div>
                </article>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
