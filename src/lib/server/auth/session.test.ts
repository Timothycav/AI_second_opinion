import { randomUUID } from "node:crypto";

import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

const SECRET = "test-secret-at-least-32-chars-aaaa";
process.env.AUTH_SECRET = SECRET;

// Dynamic cookie store the mocked `next/headers.cookies()` reads from.
const cookieStore = new Map<string, string>();
const redirects: string[] = [];

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => {
      const value = cookieStore.get(name);
      return value === undefined ? undefined : { name, value };
    },
    set: (name: string, value: string) => {
      cookieStore.set(name, value);
    },
  }),
}));

vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    redirects.push(path);
    const err = new Error(`NEXT_REDIRECT:${path}`);
    (err as unknown as { digest?: string }).digest = `NEXT_REDIRECT;replace;${path};307;`;
    throw err;
  },
}));

import { encodeSessionCookie, type SessionPayload } from "./cookies";
import { SESSION_COOKIE_NAME } from "./constants";

// Lazy import so the mocks above are in place before session.ts evaluates.
async function loadSession() {
  return import("./session");
}

function setCookieFor(payload: SessionPayload) {
  cookieStore.set(SESSION_COOKIE_NAME, encodeSessionCookie(payload, SECRET));
}

function makePayload(role: "student" | "faculty"): SessionPayload {
  return {
    sid: randomUUID(),
    uid: randomUUID(),
    role,
    exp: Math.floor(Date.now() / 1000) + 3600,
  };
}

describe("requireSession role gating", () => {
  beforeAll(() => {
    // Silence any process.env noise we might set.
  });

  afterEach(() => {
    cookieStore.clear();
    redirects.length = 0;
  });

  afterAll(() => {
    vi.restoreAllMocks();
  });

  it("redirects anonymous visitors to /login", async () => {
    const { requireSession } = await loadSession();
    await expect(requireSession()).rejects.toThrow(/NEXT_REDIRECT:\/login/);
    expect(redirects).toEqual(["/login"]);
  });

  it("redirects anonymous visitors to /login even when a role is required", async () => {
    const { requireSession } = await loadSession();
    await expect(requireSession("student")).rejects.toThrow(/NEXT_REDIRECT:\/login/);
    expect(redirects).toEqual(["/login"]);
  });

  it("bounces a student session off a faculty-only page to /student", async () => {
    setCookieFor(makePayload("student"));
    const { requireSession } = await loadSession();
    await expect(requireSession("faculty")).rejects.toThrow(/NEXT_REDIRECT:\/student/);
    expect(redirects).toEqual(["/student"]);
  });

  it("bounces a faculty session off a student-only page to /faculty", async () => {
    setCookieFor(makePayload("faculty"));
    const { requireSession } = await loadSession();
    await expect(requireSession("student")).rejects.toThrow(/NEXT_REDIRECT:\/faculty/);
    expect(redirects).toEqual(["/faculty"]);
  });

  it("returns the session payload when the role matches", async () => {
    const payload = makePayload("student");
    setCookieFor(payload);
    const { requireSession } = await loadSession();
    await expect(requireSession("student")).resolves.toEqual(payload);
    expect(redirects).toEqual([]);
  });

  it("treats a tampered cookie as anonymous", async () => {
    const payload = makePayload("student");
    // Build a cookie with role swapped in the JSON, re-encoded without a valid
    // signature against SECRET.
    const tampered: SessionPayload = { ...payload, role: "faculty" };
    const bad = encodeSessionCookie(tampered, "wrong-secret-also-32-chars-xxxx");
    cookieStore.set(SESSION_COOKIE_NAME, bad);
    const { requireSession } = await loadSession();
    await expect(requireSession("faculty")).rejects.toThrow(/NEXT_REDIRECT:\/login/);
    expect(redirects).toEqual(["/login"]);
  });
});
