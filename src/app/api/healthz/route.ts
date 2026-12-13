import { NextResponse } from "next/server";

import { CLAUDE_MODEL } from "@config/model";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET() {
  return NextResponse.json({
    ok: true,
    service: "ai-second-opinion",
    model: CLAUDE_MODEL,
    time: new Date().toISOString(),
  });
}
