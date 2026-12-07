import type { Context } from "hono";
import type { AppEnvironment } from "./bindings.js";
import { errorResponse } from "./errors.js";

export const LOGIN_RATE_WINDOW_MS = 10 * 60 * 1000;
export const USER_RATE_WINDOW_MS = 60 * 60 * 1000;

export async function loginRateLimitKey(clientIp: string | null): Promise<string> {
  if (!clientIp) return "login:ip:local";
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(clientIp));
  const hash = Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
  return `login:ip:${hash}`;
}

export async function enforceRateLimit(
  context: Context<AppEnvironment>,
  key: string,
  limit: number,
  windowMs: number,
  now = Date.now(),
): Promise<Response | null> {
  const row = await context.env.DB.prepare(
    `INSERT INTO rate_limits (key, window_start, count)
     VALUES (?, ?, 1)
     ON CONFLICT(key) DO UPDATE SET
       window_start = CASE
         WHEN rate_limits.window_start + ? <= excluded.window_start THEN excluded.window_start
         ELSE rate_limits.window_start
       END,
       count = CASE
         WHEN rate_limits.window_start + ? <= excluded.window_start THEN 1
         ELSE rate_limits.count + 1
       END
     RETURNING count, window_start`,
  )
    .bind(key, now, windowMs, windowMs)
    .first<{ count: number; window_start: number }>();
  if (!row) throw new Error("Rate-limit upsert returned no row");
  if (row.count <= limit) return null;

  const retryAfterSeconds = Math.max(
    1,
    Math.ceil((row.window_start + windowMs - now) / 1000),
  );
  context.header("Retry-After", String(retryAfterSeconds));
  return errorResponse(context, "RATE_LIMITED", "Too many requests");
}
