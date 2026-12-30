import type { MetadataRoute } from "next";

import { listArticles } from "@/lib/learn/content";
import { SITE_URL } from "@/lib/learn/site";

export const dynamic = "force-static";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const articles = await listArticles();

  const base: MetadataRoute.Sitemap = [
    {
      url: `${SITE_URL}/`,
      changeFrequency: "monthly",
      priority: 1,
    },
    {
      url: `${SITE_URL}/learn`,
      changeFrequency: "weekly",
      priority: 0.8,
    },
    {
      url: `${SITE_URL}/taxonomy`,
      changeFrequency: "yearly",
      priority: 0.9,
    },
    {
      url: `${SITE_URL}/about`,
      changeFrequency: "yearly",
      priority: 0.6,
    },
  ];

  const articleEntries: MetadataRoute.Sitemap = articles.map(({ frontmatter }) => ({
    url: frontmatter.canonical,
    lastModified: new Date(`${frontmatter.updated}T00:00:00Z`),
    changeFrequency: "monthly",
    priority: 0.7,
  }));

  return [...base, ...articleEntries];
}
