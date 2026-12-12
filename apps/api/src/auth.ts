import type { MiddlewareHandler } from "hono";
import { hostOnlyCookie } from "../../../shared/cookies.js";
import { prefixedUlid } from "../../../shared/ids.js";
import type { AppEnvironment, AuthenticatedUser } from "./bindings.js";
import { errorResponse } from "./errors.js";

const SESSION_COOKIE = "__Host-vasid";
const ABSOLUTE_SESSION_MS = 7 * 24 * 60 * 60 * 1000;
const IDLE_SESSION_MS = 8 * 60 * 60 * 1000;
const LAST_SEEN_WRITE_INTERVAL_MS = 10 * 60 * 1000;
const SESSION_COOKIE_MAX_AGE_SECONDS = 7 * 24 * 60 * 60;
const routeGuardRoles = new WeakMap<Function, readonly AuthenticatedUser["role"][]>();

interface SessionUserRow {
  session_id: string;
  user_id: string;
  token_hash: string;
  last_seen_at: string;
  expires_at: string;
  id: string;
  role: AuthenticatedUser["role"];
  portal_type: "academy" | "prime";
  login_id: string;
  name: string;
  must_change_password: number;
  status: AuthenticatedUser["status"];
  student_id: string | null;
  trainer_id: string | null;
}

export function hashSessionToken(token: string): Promise<ArrayBuffer> {
  return crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
}

function toHex(bytes: ArrayBuffer): string {
  return Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function sessionTokenHash(token: string): Promise<string> {
  return toHex(await hashSessionToken(token));
}

function newSessionToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

export async function createSession(
  database: D1Database,
  userId: string,
  now = new Date(),
): Promise<{ token: string; sessionId: string }> {
  const token = newSessionToken();
  const at = now.toISOString();
  const expiresAt = new Date(now.getTime() + ABSOLUTE_SESSION_MS).toISOString();
  const sessionId = prefixedUlid("ses", now.getTime());
  await database
    .prepare(
      `INSERT INTO sessions
        (id, token_hash, user_id, created_at, updated_at, last_seen_at, expires_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(sessionId, await sessionTokenHash(token), userId, at, at, at, expiresAt)
    .run();

  return { token, sessionId };
}

export function sessionCookie(token: string): string {
  return hostOnlyCookie(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "Lax",
    maxAge: SESSION_COOKIE_MAX_AGE_SECONDS,
  });
}

export function clearedSessionCookie(): string {
  return hostOnlyCookie(SESSION_COOKIE, "", { maxAge: 0 });
}

function readSessionToken(cookieHeader: string | undefined): string | null {
  if (!cookieHeader) return null;
  for (const entry of cookieHeader.split(";")) {
    const separator = entry.indexOf("=");
    if (separator < 0 || entry.slice(0, separator).trim() !== SESSION_COOKIE) continue;
    const value = entry.slice(separator + 1).trim();
    return /^[A-Za-z0-9_-]{43}$/.test(value) ? value : "";
  }
  return null;
}

function canUseWhilePasswordChangeRequired(method: string, pathname: string): boolean {
  return (
    (method === "GET" && pathname === "/api/v1/auth/me") ||
    (method === "POST" &&
      (pathname === "/api/v1/auth/change-password" || pathname === "/api/v1/auth/logout"))
  );
}

function unauthenticated(context: Parameters<MiddlewareHandler<AppEnvironment>>[0]) {
  return errorResponse(context, "UNAUTHENTICATED", "Authentication required");
}

export const sessionMiddleware: MiddlewareHandler<AppEnvironment> = async (context, next) => {
  const pathname = new URL(context.req.url).pathname;
  if (pathname === "/api/v1/auth/login") {
    return next();
  }

  const token = readSessionToken(context.req.header("Cookie"));
  if (token === null) {
    return next();
  }
  if (!token) {
    context.header("Set-Cookie", clearedSessionCookie());
    return unauthenticated(context);
  }

  const tokenHash = await sessionTokenHash(token);
  const row = await context.env.DB.prepare(
    `SELECT
      s.id AS session_id,
      s.user_id,
      s.token_hash,
      s.last_seen_at,
      s.expires_at,
      u.id,
      u.role,
      u.portal_type,
      u.login_id,
      u.name,
      u.must_change_password,
      u.status,
      u.student_id,
      u.trainer_id
     FROM sessions AS s
     INNER JOIN users AS u ON u.id = s.user_id
     WHERE s.token_hash = ?
     LIMIT 1`,
  )
    .bind(tokenHash)
    .first<SessionUserRow>();

  if (!row) {
    context.header("Set-Cookie", clearedSessionCookie());
    return unauthenticated(context);
  }

  const now = Date.now();
  const lastSeenTime = Date.parse(row.last_seen_at);
  const expiresTime = Date.parse(row.expires_at);
  const expired =
    row.status !== "active" ||
    !Number.isFinite(lastSeenTime) ||
    !Number.isFinite(expiresTime) ||
    expiresTime <= now ||
    lastSeenTime <= now - IDLE_SESSION_MS;
  if (expired) {
    await context.env.DB.prepare("DELETE FROM sessions WHERE id = ?").bind(row.session_id).run();
    context.header("Set-Cookie", clearedSessionCookie());
    return unauthenticated(context);
  }

  const user: AuthenticatedUser = {
    id: row.id,
    role: row.portal_type === "prime" ? "prime" : row.role,
    loginId: row.login_id,
    name: row.name,
    mustChangePassword: row.must_change_password === 1,
    status: row.status,
    studentId: row.student_id,
    trainerId: row.trainer_id,
  };
  context.set("user", user);
  context.set("sessionId", row.session_id);

  if (now - lastSeenTime > LAST_SEEN_WRITE_INTERVAL_MS) {
    const updatedAt = new Date(now).toISOString();
    await context.env.DB.prepare(
      "UPDATE sessions SET last_seen_at = ?, updated_at = ? WHERE id = ?",
    )
      .bind(updatedAt, updatedAt, row.session_id)
      .run();
  }

  if (
    user.mustChangePassword &&
    !canUseWhilePasswordChangeRequired(context.req.method, pathname)
  ) {
    return errorResponse(context, "FORBIDDEN", "Password change required", {
      reason: "PASSWORD_CHANGE_REQUIRED",
    });
  }

  return next();
};

export function authenticatedUser(
  context: Parameters<MiddlewareHandler<AppEnvironment>>[0],
): AuthenticatedUser {
  const user = context.get("user");
  if (!user) {
    throw new Error("Authenticated user is unavailable after requireAuth");
  }
  return user;
}

export const requireAuth: MiddlewareHandler<AppEnvironment> = async (context, next) => {
  if (!context.get("user")) {
    return unauthenticated(context);
  }
  return next();
};
routeGuardRoles.set(requireAuth, ["admin", "teacher", "student", "prime"]);

export function getRouteGuardRoles(
  handler: Function,
): readonly AuthenticatedUser["role"][] | undefined {
  return routeGuardRoles.get(handler);
}

export function requireRole(
  ...roles: AuthenticatedUser["role"][]
): MiddlewareHandler<AppEnvironment> {
  const guard: MiddlewareHandler<AppEnvironment> = async (context, next) => {
    const user = context.get("user");
    if (!user) {
      return unauthenticated(context);
    }
    if (!roles.includes(user.role)) {
      return errorResponse(context, "FORBIDDEN", "Insufficient permissions");
    }
    return next();
  };
  routeGuardRoles.set(guard, roles);
  return guard;
}

export function scopeFor(user: AuthenticatedUser): {
  role: AuthenticatedUser["role"];
  studentId: string | null;
  trainerId: string | null;
} {
  return { role: user.role, studentId: user.studentId, trainerId: user.trainerId };
}
