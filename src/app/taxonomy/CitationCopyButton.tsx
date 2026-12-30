"use client";

import { useState } from "react";

/**
 * Copy-to-clipboard button for the How-to-cite block. Clipboard API is only
 * available in the browser, so this must be a client component.
 */
export function CitationCopyButton({ text }: { text: string }) {
  const [state, setState] = useState<"idle" | "copied" | "error">("idle");

  async function onClick() {
    try {
      await navigator.clipboard.writeText(text);
      setState("copied");
      setTimeout(() => setState("idle"), 1500);
    } catch {
      setState("error");
      setTimeout(() => setState("idle"), 1500);
    }
  }

  return (
    <button
      type="button"
      onClick={onClick}
      className="btn btn-secondary btn-xs"
      aria-live="polite"
    >
      {state === "copied" ? "Copied" : state === "error" ? "Copy failed" : "Copy citation"}
    </button>
  );
}
