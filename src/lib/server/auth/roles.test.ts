import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { roleForEmail } from "./roles";

describe("roleForEmail", () => {
  const originalAllowlist = process.env.FACULTY_EMAILS;

  beforeEach(() => {
    delete process.env.FACULTY_EMAILS;
  });

  afterEach(() => {
    process.env.FACULTY_EMAILS = originalAllowlist;
  });

  it("defaults to student when allowlist is empty", () => {
    expect(roleForEmail("student@school.edu")).toBe("student");
  });

  it("returns faculty when email is on the allowlist (case-insensitive)", () => {
    process.env.FACULTY_EMAILS = "FAC@school.edu, other@school.edu";
    expect(roleForEmail("fac@school.edu")).toBe("faculty");
    expect(roleForEmail("  Fac@School.edu  ")).toBe("faculty");
    expect(roleForEmail("stu@school.edu")).toBe("student");
  });

  it("ignores empty allowlist entries", () => {
    process.env.FACULTY_EMAILS = ",,  ,fac@school.edu,";
    expect(roleForEmail("fac@school.edu")).toBe("faculty");
    expect(roleForEmail("")).toBe("student");
  });
});
