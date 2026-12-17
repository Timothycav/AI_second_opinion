import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { getArticle, listSlugs } from "@/lib/learn/content";
import { renderMarkdown } from "@/lib/learn/markdown";
import { SITE_URL } from "@/lib/learn/site";

export const dynamic = "force-static";
export const dynamicParams = false;

export async function generateStaticParams() {
  const slugs = await listSlugs();
  return slugs.map((slug) => ({ slug }));
}

type PageProps = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const article = await getArticle(slug);
  if (!article) return { title: "Not found" };
  const { frontmatter } = article;
  const url = frontmatter.canonical;
  return {
    title: `${frontmatter.title} — AI Second Opinion`,
    description: frontmatter.description,
    alternates: { canonical: url },
    openGraph: {
      title: frontmatter.title,
      description: frontmatter.description,
      url,
      type: "article",
      publishedTime: frontmatter.published,
      modifiedTime: frontmatter.updated,
      authors: [frontmatter.author],
      tags: frontmatter.tags,
    },
    twitter: {
      card: "summary_large_image",
      title: frontmatter.title,
      description: frontmatter.description,
    },
  };
}

function formatDate(iso: string): string {
  const date = new Date(`${iso}T00:00:00Z`);
  return date.toLocaleDateString("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  });
}

export default async function LearnArticlePage({ params }: PageProps) {
  const { slug } = await params;
  const article = await getArticle(slug);
  if (!article) notFound();
  const { frontmatter } = article;
  const html = await renderMarkdown(article.body);

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: frontmatter.title,
    description: frontmatter.description,
    datePublished: frontmatter.published,
    dateModified: frontmatter.updated,
    author: { "@type": "Organization", name: frontmatter.author },
    publisher: {
      "@type": "Organization",
      name: "AI Second Opinion",
      url: SITE_URL,
    },
    mainEntityOfPage: { "@type": "WebPage", "@id": frontmatter.canonical },
    keywords: frontmatter.tags.join(", "),
  };

  return (
    <main className="page page-md">
      <nav className="text-xs text-ink-600" aria-label="Breadcrumb">
        <Link href="/learn" className="hover:text-ink-900">
          ← All articles
        </Link>
      </nav>

      <article className="flex flex-col gap-6">
        <header className="flex flex-col gap-3">
          <h1 className="font-serif text-3xl font-semibold tracking-tight text-ink-900 sm:text-4xl">
            {frontmatter.title}
          </h1>
          <p className="text-base text-ink-700">{frontmatter.description}</p>
          <div className="flex flex-wrap items-center gap-2 text-xs text-ink-500">
            <span>{frontmatter.author}</span>
            <span aria-hidden="true">·</span>
            <time dateTime={frontmatter.published}>
              Published {formatDate(frontmatter.published)}
            </time>
            {frontmatter.updated !== frontmatter.published ? (
              <>
                <span aria-hidden="true">·</span>
                <time dateTime={frontmatter.updated}>
                  Updated {formatDate(frontmatter.updated)}
                </time>
              </>
            ) : null}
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
        </header>

        <div
          className="learn-prose"
          dangerouslySetInnerHTML={{ __html: html }}
        />
      </article>

      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
    </main>
  );
}
