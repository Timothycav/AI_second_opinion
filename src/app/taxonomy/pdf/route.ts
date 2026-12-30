import PDFDocument from "pdfkit";

import { SITE_URL } from "@/lib/learn/site";
import {
  TAXONOMY_AUTHOR,
  TAXONOMY_ENTRIES,
  TAXONOMY_LICENSE,
  TAXONOMY_NAME,
  TAXONOMY_PUBLISHED,
  TAXONOMY_VERSION,
  cite,
} from "@config/taxonomy";

export const runtime = "nodejs";
// Build-time prerender of PDFKit routes resolves font AFM files relative to
// the generator's cwd, which the Vercel build host can't satisfy. Render on
// request instead; CDN cache-control still gives us one-shot semantics.
export const dynamic = "force-dynamic";

/**
 * One-page printable PDF of the taxonomy. Serves `application/pdf` with a
 * suggested filename. Uses pdfkit (Node runtime only, no native deps).
 */
export async function GET(): Promise<Response> {
  const pdfBuffer = await renderTaxonomyPdf();
  const bytes = new Uint8Array(pdfBuffer);
  return new Response(bytes, {
    status: 200,
    headers: {
      "content-type": "application/pdf",
      "content-length": String(bytes.length),
      "content-disposition": `attachment; filename="second-opinion-taxonomy-v${TAXONOMY_VERSION}.pdf"`,
      "cache-control": "public, max-age=3600",
    },
  });
}

function renderTaxonomyPdf(): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    // Letter page; tight margins so the table + metadata fit on one page.
    const doc = new PDFDocument({
      size: "LETTER",
      margins: { top: 42, bottom: 42, left: 48, right: 48 },
      info: {
        Title: TAXONOMY_NAME,
        Author: TAXONOMY_AUTHOR,
        Subject: `Version ${TAXONOMY_VERSION}, published ${TAXONOMY_PUBLISHED}`,
      },
    });

    const chunks: Buffer[] = [];
    doc.on("data", (chunk: Buffer) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    // Header
    doc
      .font("Helvetica-Bold")
      .fontSize(16)
      .text(TAXONOMY_NAME, { align: "left" });
    doc.moveDown(0.2);
    doc
      .font("Helvetica")
      .fontSize(10)
      .fillColor("#444")
      .text(
        `Version ${TAXONOMY_VERSION}  ·  Published ${TAXONOMY_PUBLISHED}  ·  Author: ${TAXONOMY_AUTHOR}`,
      );
    doc.moveDown(0.8);

    // Table
    const left = doc.page.margins.left;
    const pageRight = doc.page.width - doc.page.margins.right;
    const usableWidth = pageRight - left;
    const col = {
      code: 46,
      name: 110,
      def: Math.floor((usableWidth - 46 - 110) * 0.55),
    };
    col.name = 110;
    const defWidth = col.def;
    const checkWidth = usableWidth - col.code - col.name - defWidth;

    doc.fillColor("#111");
    const headerY = doc.y;
    doc.font("Helvetica-Bold").fontSize(8.5);
    doc.text("CODE", left, headerY, { width: col.code });
    doc.text("FAILURE MODE", left + col.code, headerY, { width: col.name });
    doc.text("DEFINITION", left + col.code + col.name, headerY, { width: defWidth });
    doc.text(
      "WHAT TO CHECK",
      left + col.code + col.name + defWidth,
      headerY,
      { width: checkWidth },
    );
    doc.moveDown(0.5);
    doc
      .moveTo(left, doc.y)
      .lineTo(pageRight, doc.y)
      .lineWidth(0.6)
      .strokeColor("#999")
      .stroke();
    doc.moveDown(0.3);

    doc.font("Helvetica").fontSize(9).fillColor("#111");
    for (const entry of TAXONOMY_ENTRIES) {
      const rowTop = doc.y;
      doc
        .font("Helvetica-Bold")
        .fontSize(9)
        .text(entry.code, left, rowTop, { width: col.code });
      doc
        .font("Helvetica-Bold")
        .fontSize(9)
        .text(entry.name, left + col.code, rowTop, { width: col.name });
      doc
        .font("Helvetica")
        .fontSize(9)
        .text(entry.definition, left + col.code + col.name, rowTop, {
          width: defWidth,
        });
      const checkTop = rowTop;
      const checkEnd =
        left + col.code + col.name + defWidth;
      doc
        .font("Helvetica")
        .fontSize(9)
        .text(entry.check, checkEnd, checkTop, { width: checkWidth });
      // Advance to the tallest cell in the row.
      doc.moveDown(0.6);
    }

    doc.moveDown(0.4);
    doc
      .moveTo(left, doc.y)
      .lineTo(pageRight, doc.y)
      .lineWidth(0.4)
      .strokeColor("#ccc")
      .stroke();
    doc.moveDown(0.4);

    // Citation
    doc
      .font("Helvetica-Bold")
      .fontSize(9.5)
      .fillColor("#111")
      .text("How to cite");
    doc.moveDown(0.2);
    doc
      .font("Helvetica")
      .fontSize(9)
      .fillColor("#222")
      .text(cite(`${SITE_URL}/taxonomy`), { width: usableWidth });
    doc.moveDown(0.6);

    // License
    doc
      .font("Helvetica-Bold")
      .fontSize(9.5)
      .fillColor("#111")
      .text("License");
    doc.moveDown(0.2);
    doc
      .font("Helvetica")
      .fontSize(9)
      .fillColor("#222")
      .text(TAXONOMY_LICENSE, { width: usableWidth });

    doc.moveDown(0.8);
    doc
      .font("Helvetica-Oblique")
      .fontSize(8)
      .fillColor("#666")
      .text(`${SITE_URL}/taxonomy`, { width: usableWidth });

    doc.end();
  });
}
