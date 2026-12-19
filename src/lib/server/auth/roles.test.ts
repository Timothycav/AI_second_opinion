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

  it("defaults .edu emails to faculty (pilot self-serve)", () => {
    expect(roleForEmail("student@school.edu")).toBe("faculty");
    expect(roleForEmail("fac@university.EDU")).toBe("faculty");
  });

  it("defaults non-.edu emails to student", () => {
    expect(roleForEmail("someone@gmail.com")).toBe("student");
    expect(roleForEmail("human@hospital.org")).toBe("student");
  });

  it("promotes allowlisted non-.edu emails to faculty (operator override)", () => {
    process.env.FACULTY_EMAILS = "ceo@gmail.com, other@school.edu";
    expect(roleForEmail("ceo@gmail.com")).toBe("faculty");
    expect(roleForEmail("  CEO@Gmail.com  ")).toBe("faculty");
    expect(roleForEmail("random@gmail.com")).toBe("student");
  });

  it("ignores empty allowlist entries", () => {
    process.env.FACULTY_EMAILS = ",,  ,ceo@gmail.com,";
    expect(roleForEmail("ceo@gmail.com")).toBe("faculty");
    expect(roleForEmail("")).toBe("student");
  });
});
