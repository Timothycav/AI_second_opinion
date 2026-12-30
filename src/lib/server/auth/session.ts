import "server-only";

import { and, eq, isNull } from "drizzle-orm";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import { db, type DbClient, type DbTx } from "@/db/client";
import { sessions, users, type UserRole } from "@/db/schema";
import { env } from "@/env";

import {
  FACULTY_HOME_PATH,
  LOGIN_PATH,
  SESSION_COOKIE_NAME,
  SESSION_DURATION_SECONDS,
  STUDENT_HOME_PATH,
} from "./constants";
import { decodeSessionCookie, encodeSessionCookie, type SessionPayload } from "./cookies";

function authSecret(): string {
  if (!env.AUTH_SECRET) {
    throw new Error("AUTH_SECRET is not set. Required for session cookie signing.");
  }
  return env.AUTH_SECRET;
}

export interface InsertedSession {
  id: string;
  expiresAt: Date;
}

/**
 * DB-only session insert + last-login bump. Takes a client so it can run inside
 * a transaction (see consumeMagicLink). Returns the row, cookie setting is the
 * caller's job via writeSessionCookie.
 */
export async function insertSessionRow(
  client: DbClient | DbTx,
  params: { userId: string },
): Promise<InsertedSession> {
  const expiresAt = new Date(Date.now() + SESSION_DURATION_SECONDS * 1000);
  const [row] = await client
    .insert(sessions)
    .values({ userId: params.userId, expiresAt })
    .returning({ id: sessions.id, expiresAt: sessions.expiresAt });
  if (!row) throw new Error("Failed to create session");

  await client.update(users).set({ lastLoginAt: new Date() }).where(eq(users.id, params.userId));

  return row;
}

export async function writeSessionCookie(
  session: InsertedSession,
  params: { userId: string; role: UserRole; isResearcher?: boolean },
): Promise<SessionPayload> {
  const payload: SessionPayload = {
    sid: session.id,
    uid: params.userId,
    role: params.role,
    exp: Math.floor(session.expiresAt.getTime() / 1000),
    isResearcher: !!params.isResearcher,
  };
  const cookie = encodeSessionCookie(payload, authSecret());

  (await cookies()).set(SESSION_COOKIE_NAME, cookie, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: session.expiresAt,
  });

  return payload;
}

export async function createSession(params: {
  userId: string;
  role: UserRole;
  isResearcher?: boolean;
}): Promise<SessionPayload> {
  const session = await insertSessionRow(db(), { userId: params.userId });
  return writeSessionCookie(session, params);
}

export async function getSession(): Promise<SessionPayload | null> {
  const raw = (await cookies()).get(SESSION_COOKIE_NAME)?.value;
  return decodeSessionCookie(raw, authSecret());
}

/**
 * Like getSession, but also verifies the session row still exists and is not
 * revoked. Use for sensitive mutations; use getSession for read-only pages
 * where the signed cookie + exp is enough.
 */
export async function getSessionVerified(): Promise<SessionPayload | null> {
  const payload = await getSession();
  if (!payload) return null;
  const rows = await db()
    .select({ id: sessions.id })
    .from(sessions)
    .where(and(eq(sessions.id, payload.sid), isNull(sessions.revokedAt)))
    .limit(1);
  if (rows.length === 0) return null;
  return payload;
}

export async function requireSession(role?: UserRole): Promise<SessionPayload> {
  const session = await getSession();
  if (!session) redirect(LOGIN_PATH);
  if (role && session.role !== role) {
    redirect(session.role === "faculty" ? FACULTY_HOME_PATH : STUDENT_HOME_PATH);
  }
  return session;
}

/**
 * Gate research surfaces (AIS-85). Must be a signed-in faculty with
 * is_researcher=true. Falls back to the role home with no indication the
 * surface exists.
 */
export async function requireResearcherSession(): Promise<SessionPayload> {
  const session = await requireSession("faculty");
  if (!session.isResearcher) redirect(FACULTY_HOME_PATH);
  return session;
}

export async function destroySession(): Promise<void> {
  const session = await getSession();
  if (session) {
    await db()
      .update(sessions)
      .set({ revokedAt: new Date() })
      .where(eq(sessions.id, session.sid));
  }
  (await cookies()).set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
}

export function homePathForRole(role: UserRole): string {
  return role === "faculty" ? FACULTY_HOME_PATH : STUDENT_HOME_PATH;
}
