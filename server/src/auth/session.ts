import { DEFAULT_UI_LANGUAGE, isUiLanguage, type UiLanguage } from "@tikklok/shared";
import { and, eq, gt, lt } from "drizzle-orm";
import type { FastifyReply, FastifyRequest } from "fastify";
import { config } from "../config.js";
import { db, schema } from "../db/index.js";
import { randomToken, sha256 } from "../lib/crypto.js";

export const SESSION_COOKIE = "tikklok_sid";
const IDLE_MS = 7 * 24 * 3600 * 1000; // signed out after 7 days without use
const ABSOLUTE_MS = 30 * 24 * 3600 * 1000; // and always after 30 days
const TOUCH_MS = 3600 * 1000; // extend at most once per hour

export interface SessionUser {
  id: string;
  email: string;
  displayName: string;
  authMethod: "local" | "entra";
  language: UiLanguage;
  sessionId: string;
}

export async function createSession(
  req: FastifyRequest,
  reply: FastifyReply,
  userId: string,
  authMethod: "local" | "entra",
): Promise<void> {
  const token = randomToken();
  const now = Date.now();
  await db.insert(schema.sessions).values({
    id: sha256(token),
    userId,
    authMethod,
    expiresAt: new Date(now + IDLE_MS),
    ip: req.ip,
    userAgent: req.headers["user-agent"]?.slice(0, 300) ?? null,
  });
  await db.update(schema.users).set({ lastLoginAt: new Date(now) }).where(eq(schema.users.id, userId));
  reply.setCookie(SESSION_COOKIE, token, {
    path: "/",
    httpOnly: true,
    secure: config.cookieSecure,
    sameSite: "lax",
    maxAge: ABSOLUTE_MS / 1000,
  });
}

export async function loadSessionUser(req: FastifyRequest): Promise<SessionUser | null> {
  const token = req.cookies[SESSION_COOKIE];
  if (!token) return null;
  const id = sha256(token);
  const now = new Date();
  const [row] = await db
    .select({
      sessionId: schema.sessions.id,
      authMethod: schema.sessions.authMethod,
      createdAt: schema.sessions.createdAt,
      lastSeenAt: schema.sessions.lastSeenAt,
      userId: schema.users.id,
      email: schema.users.email,
      displayName: schema.users.displayName,
      isActive: schema.users.isActive,
      uiLanguage: schema.users.uiLanguage,
    })
    .from(schema.sessions)
    .innerJoin(schema.users, eq(schema.users.id, schema.sessions.userId))
    .where(and(eq(schema.sessions.id, id), gt(schema.sessions.expiresAt, now)));

  if (!row || !row.isActive || now.getTime() - row.createdAt.getTime() > ABSOLUTE_MS) return null;

  if (now.getTime() - row.lastSeenAt.getTime() > TOUCH_MS) {
    await db
      .update(schema.sessions)
      .set({ lastSeenAt: now, expiresAt: new Date(now.getTime() + IDLE_MS) })
      .where(eq(schema.sessions.id, id));
  }

  return {
    id: row.userId,
    email: row.email,
    displayName: row.displayName,
    authMethod: row.authMethod as SessionUser["authMethod"],
    language: isUiLanguage(row.uiLanguage) ? row.uiLanguage : DEFAULT_UI_LANGUAGE,
    sessionId: row.sessionId,
  };
}

export async function destroySession(req: FastifyRequest, reply: FastifyReply): Promise<void> {
  const token = req.cookies[SESSION_COOKIE];
  if (token) await db.delete(schema.sessions).where(eq(schema.sessions.id, sha256(token)));
  reply.clearCookie(SESSION_COOKIE, { path: "/" });
}

export async function destroyUserSessions(userId: string): Promise<void> {
  await db.delete(schema.sessions).where(eq(schema.sessions.userId, userId));
}

export async function purgeExpiredSessions(): Promise<void> {
  await db.delete(schema.sessions).where(lt(schema.sessions.expiresAt, new Date()));
}
