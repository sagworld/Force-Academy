import { SELF } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import {
  LOGIN_RATE_WINDOW_MS,
  loginRateLimitKey,
} from "../src/rate-limit.js";
import { database, getFixtures, testOrigin } from "./helpers/fixtures.js";

function request(
  path: string,
  options: { cookie?: string; body?: unknown } = {},
): Promise<Response> {
  const headers = new Headers({ Origin: testOrigin });
  if (options.cookie) headers.set("Cookie", options.cookie);
  if (options.body !== undefined) headers.set("Content-Type", "application/json");
  return SELF.fetch(`${testOrigin}${path}`, {
    method: "POST",
    headers,
    ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
  });
}

describe("D1 request rate limits", () => {
  it("limits login attempts per client IP and returns Retry-After", async () => {
    const body = { identifier: "unknown@example.test", password: "incorrect-password" };
    for (let attempt = 0; attempt < 20; attempt += 1) {
      expect((await request("/api/v1/auth/login", { body })).status).toBe(401);
    }

    const limited = await request("/api/v1/auth/login", { body });
    expect(limited.status).toBe(429);
    expect(limited.headers.get("retry-after")).toMatch(/^\d+$/);
    expect(Number(limited.headers.get("retry-after"))).toBeLessThanOrEqual(600);
    await expect(limited.json()).resolves.toMatchObject({ code: "RATE_LIMITED" });
  });

  it("limits password changes per signed-in user", async () => {
    const { users } = getFixtures();
    const body = { currentPassword: "wrong-current-password", newPassword: "new-password-123" };
    for (let attempt = 0; attempt < 10; attempt += 1) {
      expect((await request("/api/v1/auth/change-password", {
        cookie: users.admin.cookie,
        body,
      })).status).toBe(401);
    }

    const limited = await request("/api/v1/auth/change-password", {
      cookie: users.admin.cookie,
      body,
    });
    expect(limited.status).toBe(429);
    expect(Number(limited.headers.get("retry-after"))).toBeLessThanOrEqual(3600);
    await expect(limited.json()).resolves.toMatchObject({ code: "RATE_LIMITED" });
  });

  it("limits file upload attempts per signed-in user", async () => {
    const { users } = getFixtures();
    for (let attempt = 0; attempt < 60; attempt += 1) {
      expect((await request("/api/v1/files", { cookie: users.admin.cookie })).status).toBe(400);
    }

    const limited = await request("/api/v1/files", { cookie: users.admin.cookie });
    expect(limited.status).toBe(429);
    expect(Number(limited.headers.get("retry-after"))).toBeLessThanOrEqual(3600);
    await expect(limited.json()).resolves.toMatchObject({ code: "RATE_LIMITED" });
  });

  it("resets a login limit after its fixed window has expired", async () => {
    const key = await loginRateLimitKey(null);
    const expiredWindow = Date.now() - LOGIN_RATE_WINDOW_MS - 1;
    await database
      .prepare("INSERT INTO rate_limits (key, window_start, count) VALUES (?, ?, 20)")
      .bind(key, expiredWindow)
      .run();

    const response = await request("/api/v1/auth/login", {
      body: { identifier: "unknown@example.test", password: "incorrect-password" },
    });
    const row = await database
      .prepare("SELECT window_start, count FROM rate_limits WHERE key = ?")
      .bind(key)
      .first<{ window_start: number; count: number }>();

    expect(response.status).toBe(401);
    expect(row?.count).toBe(1);
    expect(row?.window_start).toBeGreaterThan(expiredWindow);
  });
});
