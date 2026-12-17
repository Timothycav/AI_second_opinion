import { describe, expect, it } from "vitest";

import {
  parseUtmCookieValue,
  parseUtmFromSearchParams,
  serializeUtmCookieValue,
  utmAttributionToRow,
} from "./utm";

describe("parseUtmFromSearchParams", () => {
  it("returns null when no utm params are present", () => {
    const sp = new URLSearchParams("?foo=bar");
    expect(parseUtmFromSearchParams(sp)).toBeNull();
  });

  it("extracts all utm params, ignoring others", () => {
    const sp = new URLSearchParams(
      "?utm_source=outreach&utm_medium=email&utm_campaign=paea-2026&other=x",
    );
    expect(parseUtmFromSearchParams(sp)).toEqual({
      utm_source: "outreach",
      utm_medium: "email",
      utm_campaign: "paea-2026",
    });
  });

  it("trims whitespace and skips empty values", () => {
    const sp = new URLSearchParams("?utm_source=  &utm_medium=%20mail%20");
    expect(parseUtmFromSearchParams(sp)).toEqual({ utm_medium: "mail" });
  });

  it("caps value length at 200 chars", () => {
    const long = "a".repeat(500);
    const sp = new URLSearchParams();
    sp.set("utm_source", long);
    const out = parseUtmFromSearchParams(sp);
    expect(out?.utm_source).toHaveLength(200);
  });
});

describe("cookie serde round-trip", () => {
  it("round-trips a full attribution", () => {
    const original = {
      utm_source: "outreach",
      utm_medium: "email",
      utm_campaign: "paea-2026",
      utm_content: "v1",
      utm_term: "ai-literacy",
    };
    const parsed = parseUtmCookieValue(serializeUtmCookieValue(original));
    expect(parsed).toEqual(original);
  });

  it("returns null for garbage cookie values", () => {
    expect(parseUtmCookieValue(undefined)).toBeNull();
    expect(parseUtmCookieValue("")).toBeNull();
    expect(parseUtmCookieValue("not-json")).toBeNull();
    expect(parseUtmCookieValue(encodeURIComponent("[]"))).toBeNull();
    expect(parseUtmCookieValue(encodeURIComponent('{"utm_source":123}'))).toBeNull();
  });

  it("drops extra fields silently", () => {
    const raw = encodeURIComponent(
      JSON.stringify({ utm_source: "x", evil: "data", email: "a@b.com" }),
    );
    expect(parseUtmCookieValue(raw)).toEqual({ utm_source: "x" });
  });
});

describe("utmAttributionToRow", () => {
  it("maps snake_case keys to DB camelCase columns", () => {
    expect(
      utmAttributionToRow({ utm_source: "outreach", utm_campaign: "spring" }),
    ).toEqual({
      utmSource: "outreach",
      utmMedium: null,
      utmCampaign: "spring",
      utmContent: null,
      utmTerm: null,
    });
  });

  it("returns all-null row when attribution is null", () => {
    expect(utmAttributionToRow(null)).toEqual({
      utmSource: null,
      utmMedium: null,
      utmCampaign: null,
      utmContent: null,
      utmTerm: null,
    });
  });
});
