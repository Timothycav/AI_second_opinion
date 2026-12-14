import { NextResponse } from "next/server";

import { buildAttemptCsv, MetricsError } from "@/lib/metrics/server";
import { requireSession } from "@/lib/server/auth/session";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(
  req: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  const session = await requireSession("faculty");
  const { id: courseId } = await ctx.params;
  const url = new URL(req.url);
  const caseSetId = url.searchParams.get("caseSetId");
  if (!caseSetId) {
    return NextResponse.json(
      { error: "caseSetId query param required" },
      { status: 400 },
    );
  }

  let csv: string;
  try {
    csv = await buildAttemptCsv({
      facultyUserId: session.uid,
      courseId,
      caseSetId,
    });
  } catch (err) {
    if (err instanceof MetricsError) {
      const status =
        err.code === "course_not_found" || err.code === "case_set_not_found"
          ? 404
          : err.code === "not_owner"
            ? 403
            : 400;
      return NextResponse.json({ error: err.code }, { status });
    }
    throw err;
  }

  const filename = `attempts-${courseId.slice(0, 8)}-${caseSetId.slice(0, 8)}.csv`;
  return new NextResponse(csv, {
    status: 200,
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="${filename}"`,
      "cache-control": "no-store",
    },
  });
}
