---
title: "Sample article — surface verification"
description: "Placeholder article used to verify the /learn routing, markdown rendering, sitemap, and SEO metadata. Remove once pillar articles ship."
slug: "test"
author: "AI Second Opinion team"
published: "2026-12-17"
updated: "2026-12-17"
tags: ["internal", "verification"]
canonical: "https://www.myai2ndopinion.com/learn/test"
---

This file exists so the `/learn` surface has something to render in CI and
on first deploy. The Clinical Marketing Officer replaces it with real
pillar articles once those land.

## What this verifies

- The `content/learn/*.md` loader reads frontmatter with `gray-matter`.
- Markdown renders through `remark` → `rehype`.
- Headings get anchor links, and tables + code blocks are styled.

### A code block

```ts
import { listArticles } from "@/lib/learn/content";

const articles = await listArticles();
```

### A small table

| Field | Purpose |
| ----- | ------- |
| title | Shown in `<h1>` and `<title>`. |
| canonical | Absolute URL emitted in `<link rel="canonical">`. |

## Soft CTA

Curious how students use AI Second Opinion in a real course?
[Sign in to request a demo](/login).
