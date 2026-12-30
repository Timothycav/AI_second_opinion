import { describe, expect, it, vi } from "vitest";
import type { NextRequest } from "next/server";

import type * as exportModule from "@/lib/research/export";
import { ResearchExportError } from "@/lib/research/export";
import { ResearchIdSaltMissingError } from "@/lib/research/ids";

vi.mock("@/lib/server/auth/session", () => ({
  getSessionVerified: vi.fn(),
}));
vi.mock("@/lib/research/export", async () => {
  const actual = await vi.importActual<typeof exportModule>("@/lib/research/export");
  return {
    ...actual,
    buildResearchExportZip: vi.fn(),
  };
});

import { getSessionVerified } from "@/lib/server/auth/session";
import { buildResearchExportZip } from "@/lib/research/export";

import { GET } from "./route";

function makeReq(url: string): NextRequest {
  return { nextUrl: new URL(url) } as unknown as NextRequest;
}

describe("GET /api/faculty/research/export", () => {
  it("401 when not signed in", async () => {
    vi.mocked(getSessionVerified).mockResolvedValue(null);
    const res = await GET(makeReq("http://x/api/faculty/research/export?courseId=c1"));
    expect(res.status).toBe(401);
  });

  it("403 when student", async () => {
    vi.mocked(getSessionVerified).mockResolvedValue({
      sid: "s",
      uid: "u",
      role: "student",
      exp: Math.floor(Date.now() / 1000) + 3600,
    });
    const res = await GET(makeReq("http://x/api/faculty/research/export?courseId=c1"));
    expect(res.status).toBe(403);
  });

  it("403 when faculty but not a researcher", async () => {
    vi.mocked(getSessionVerified).mockResolvedValue({
      sid: "s",
      uid: "u",
      role: "faculty",
      exp: Math.floor(Date.now() / 1000) + 3600,
      isResearcher: false,
    });
    const res = await GET(makeReq("http://x/api/faculty/research/export?courseId=c1"));
    expect(res.status).toBe(403);
  });

  it("400 when courseId missing", async () => {
    vi.mocked(getSessionVerified).mockResolvedValue({
      sid: "s",
      uid: "u",
      role: "faculty",
      exp: Math.floor(Date.now() / 1000) + 3600,
      isResearcher: true,
    });
    const res = await GET(makeReq("http://x/api/faculty/research/export"));
    expect(res.status).toBe(400);
  });

  it("500 and clear error when RESEARCH_ID_SALT is missing", async () => {
    vi.mocked(getSessionVerified).mockResolvedValue({
      sid: "s",
      uid: "u",
      role: "faculty",
      exp: Math.floor(Date.now() / 1000) + 3600,
      isResearcher: true,
    });
    vi.mocked(buildResearchExportZip).mockRejectedValue(new ResearchIdSaltMissingError());
    const res = await GET(makeReq("http://x/api/faculty/research/export?courseId=c1"));
    expect(res.status).toBe(500);
    const body = (await res.json()) as { error: string };
    expect(body.error).toMatch(/RESEARCH_ID_SALT/);
  });

  it("maps ResearchExportError codes to HTTP statuses", async () => {
    vi.mocked(getSessionVerified).mockResolvedValue({
      sid: "s",
      uid: "u",
      role: "faculty",
      exp: Math.floor(Date.now() / 1000) + 3600,
      isResearcher: true,
    });
    vi.mocked(buildResearchExportZip).mockRejectedValue(
      new ResearchExportError("missing", "course_not_found"),
    );
    const res1 = await GET(makeReq("http://x/api/faculty/research/export?courseId=c1"));
    expect(res1.status).toBe(404);

    vi.mocked(buildResearchExportZip).mockRejectedValue(
      new ResearchExportError("not owner", "not_owner"),
    );
    const res2 = await GET(makeReq("http://x/api/faculty/research/export?courseId=c1"));
    expect(res2.status).toBe(403);

    vi.mocked(buildResearchExportZip).mockRejectedValue(
      new ResearchExportError("not research", "not_research_enabled"),
    );
    const res3 = await GET(makeReq("http://x/api/faculty/research/export?courseId=c1"));
    expect(res3.status).toBe(400);
  });

  it("streams the zip with a filename content-disposition on success", async () => {
    vi.mocked(getSessionVerified).mockResolvedValue({
      sid: "s",
      uid: "u",
      role: "faculty",
      exp: Math.floor(Date.now() / 1000) + 3600,
      isResearcher: true,
    });
    const zip = Buffer.from("PKzip-stub");
    vi.mocked(buildResearchExportZip).mockResolvedValue({
      filename: "research-export-foo-2026-12-30.zip",
      zip,
      consentedCount: 2,
      excludedCount: 1,
      attemptCount: 10,
    });
    const res = await GET(makeReq("http://x/api/faculty/research/export?courseId=c1"));
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("application/zip");
    expect(res.headers.get("content-disposition")).toContain(
      `filename="research-export-foo-2026-12-30.zip"`,
    );
    const body = Buffer.from(await res.arrayBuffer());
    expect(body.equals(zip)).toBe(true);
  });
});
