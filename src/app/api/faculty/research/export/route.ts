import { NextResponse, type NextRequest } from "next/server";

import { getSessionVerified } from "@/lib/server/auth/session";
import {
  buildResearchExportZip,
  ResearchExportError,
} from "@/lib/research/export";
import { ResearchIdSaltMissingError } from "@/lib/research/ids";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/faculty/research/export?courseId=<id>
 *
 * Streams a ZIP of de-identified research files for the given course.
 * Gated on: signed-in faculty with is_researcher=true AND owns the course
 * AND the course has research_enabled=true. Only consented students appear
 * in the output.
 */
export async function GET(req: NextRequest) {
  const session = await getSessionVerified();
  if (!session) {
    return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  }
  if (session.role !== "faculty" || !session.isResearcher) {
    return NextResponse.json({ error: "Not authorized." }, { status: 403 });
  }

  const courseId = req.nextUrl.searchParams.get("courseId");
  if (!courseId) {
    return NextResponse.json({ error: "courseId is required." }, { status: 400 });
  }

  try {
    const result = await buildResearchExportZip({
      facultyUserId: session.uid,
      courseId,
    });
    return new NextResponse(new Uint8Array(result.zip), {
      status: 200,
      headers: {
        "content-type": "application/zip",
        "content-disposition": `attachment; filename="${result.filename}"`,
        "cache-control": "no-store",
      },
    });
  } catch (err) {
    if (err instanceof ResearchExportError) {
      const status =
        err.code === "course_not_found"
          ? 404
          : err.code === "not_owner" || err.code === "not_a_researcher"
            ? 403
            : 400;
      return NextResponse.json({ error: err.message }, { status });
    }
    if (err instanceof ResearchIdSaltMissingError) {
      console.error("[research/export] missing RESEARCH_ID_SALT", err);
      return NextResponse.json(
        {
          error:
            "Research export is not configured on this server. Please set the RESEARCH_ID_SALT environment variable.",
        },
        { status: 500 },
      );
    }
    console.error("[research/export] unexpected", err);
    return NextResponse.json({ error: "Internal error." }, { status: 500 });
  }
}
