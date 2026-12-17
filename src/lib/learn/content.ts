import { promises as fs } from "node:fs";
import path from "node:path";

import matter from "gray-matter";
import { z } from "zod";

const CONTENT_DIR = path.join(process.cwd(), "content", "learn");

const FrontmatterSchema = z.object({
  title: z.string().min(1),
  description: z.string().min(1).max(200),
  slug: z.string().min(1),
  author: z.string().default("AI Second Opinion team"),
  published: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  updated: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  tags: z.array(z.string()).default([]),
  canonical: z.string().url(),
});

export type LearnFrontmatter = z.infer<typeof FrontmatterSchema>;

export type LearnArticle = {
  frontmatter: LearnFrontmatter;
  body: string;
};

async function readArticleFile(slug: string): Promise<LearnArticle | null> {
  const filePath = path.join(CONTENT_DIR, `${slug}.md`);
  let raw: string;
  try {
    raw = await fs.readFile(filePath, "utf8");
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw err;
  }
  const parsed = matter(raw);
  const result = FrontmatterSchema.safeParse(parsed.data);
  if (!result.success) {
    throw new Error(
      `Invalid frontmatter in content/learn/${slug}.md: ${result.error.issues
        .map((i) => `${i.path.join(".")}: ${i.message}`)
        .join("; ")}`,
    );
  }
  if (result.data.slug !== slug) {
    throw new Error(
      `Slug mismatch in content/learn/${slug}.md: frontmatter slug is "${result.data.slug}"`,
    );
  }
  return { frontmatter: result.data, body: parsed.content };
}

export async function listArticles(): Promise<LearnArticle[]> {
  let entries: string[];
  try {
    entries = await fs.readdir(CONTENT_DIR);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw err;
  }
  const slugs = entries
    .filter((name) => name.endsWith(".md"))
    .map((name) => name.replace(/\.md$/, ""));
  const articles = await Promise.all(slugs.map(readArticleFile));
  return articles
    .filter((a): a is LearnArticle => a !== null)
    .sort((a, b) =>
      b.frontmatter.published.localeCompare(a.frontmatter.published),
    );
}

export async function getArticle(slug: string): Promise<LearnArticle | null> {
  if (!/^[a-z0-9-]+$/.test(slug)) return null;
  return readArticleFile(slug);
}

export async function listSlugs(): Promise<string[]> {
  const articles = await listArticles();
  return articles.map((a) => a.frontmatter.slug);
}
