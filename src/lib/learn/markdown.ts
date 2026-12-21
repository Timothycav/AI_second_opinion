import rehypeAutolinkHeadings from "rehype-autolink-headings";
import rehypeSlug from "rehype-slug";
import rehypeStringify from "rehype-stringify";
import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";
import remarkRehype from "remark-rehype";
import { unified } from "unified";
import type { Element, Root } from "hast";
import { visit } from "unist-util-visit";

// Tag a `<p>` whose only child is an `<a>` (no surrounding text) with the
// `cta-button` class. CSS alone cannot distinguish an inline link from a
// lone-link paragraph because text nodes are not siblings for `:only-child`.
function rehypeCtaButtons() {
  return (tree: Root) => {
    visit(tree, "element", (node: Element) => {
      if (node.tagName !== "p") return;
      if (node.children.length !== 1) return;
      const only = node.children[0];
      if (!only || only.type !== "element" || only.tagName !== "a") return;
      const existing = Array.isArray(node.properties?.className)
        ? (node.properties!.className as string[])
        : [];
      node.properties = { ...node.properties, className: [...existing, "cta-button"] };
    });
  };
}

const processor = unified()
  .use(remarkParse)
  .use(remarkGfm)
  .use(remarkRehype)
  .use(rehypeSlug)
  .use(rehypeAutolinkHeadings, {
    behavior: "append",
    properties: {
      className: ["heading-anchor"],
      ariaLabel: "Link to this section",
    },
    content: {
      type: "text",
      value: "#",
    },
  })
  .use(rehypeCtaButtons)
  .use(rehypeStringify);

export async function renderMarkdown(body: string): Promise<string> {
  const file = await processor.process(body);
  return String(file);
}
