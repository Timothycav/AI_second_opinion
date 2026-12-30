import { describe, expect, it } from "vitest";

import { DEFAULT_CONSENT_TEXT, ResearchConsentError } from "./consent";

describe("consent static bits", () => {
  it("DEFAULT_CONSENT_TEXT names the key promises (no PHI / can revoke / voluntary)", () => {
    // Guards the drift that would turn the student consent screen into
    // something the IRB didn't approve.
    expect(DEFAULT_CONSENT_TEXT).toMatch(/voluntary/i);
    expect(DEFAULT_CONSENT_TEXT).toMatch(/revoke/i);
    expect(DEFAULT_CONSENT_TEXT).toMatch(/no names/i);
  });

  it("ResearchConsentError carries a typed code", () => {
    const e = new ResearchConsentError("x", "course_not_found");
    expect(e.code).toBe("course_not_found");
    expect(e.name).toBe("ResearchConsentError");
  });
});
