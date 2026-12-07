import { SELF } from "cloudflare:test";
import { describe, expect, it, vi } from "vitest";
import { hostOnlyCookie, type HostOnlyCookieOptions } from "../../../shared/cookies.js";
import { getFixtures, testPassword } from "./helpers/fixtures.js";

const productionOrigin = "https://shauryaacademy.primesolutions.app";

describe("Worker API and static assets", () => {
  it("reports health after querying D1", async () => {
    const response = await SELF.fetch(`${productionOrigin}/api/v1/health`);

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      data: { status: "ok", env: "production", db: "ok" },
    });
  });

  it("returns a JSON 404 for unknown API routes", async () => {
    for (const path of ["/api/v1/missing", "/api/missing", "/api/v2/missing"]) {
      const response = await SELF.fetch(`${productionOrigin}${path}`);

      expect(response.status).toBe(404);
      const body = await response.json();
      expect(body).toMatchObject({
        code: "NOT_FOUND",
        message: "API route not found",
        requestId: expect.any(String),
      });
      expect(response.headers.get("content-type")).toContain("application/json");
    }
  });

  it("rejects JSON bodies larger than 1 MB with a JSON 413", async () => {
    const body = JSON.stringify({ value: "x".repeat(1024 * 1024) });
    const response = await SELF.fetch(`${productionOrigin}/api/v1/__test/origin`, {
      method: "POST",
      headers: {
        Origin: productionOrigin,
        "Content-Type": "application/json",
      },
      body,
    });

    expect(response.status).toBe(413);
    await expect(response.json()).resolves.toMatchObject({
      code: "PAYLOAD_TOO_LARGE",
      requestId: expect.any(String),
    });
  });

  it("does not include stack traces or internal messages in 500 responses", async () => {
    const response = await SELF.fetch(`${productionOrigin}/api/v1/__test/error`);
    const body = await response.text();

    expect(response.status).toBe(500);
    expect(body).toContain('"code":"INTERNAL"');
    expect(body).not.toContain("stack");
    expect(body).not.toContain("test-only internal failure");
  });

  it("writes structured request logs without credentials, cookies, or query strings", async () => {
    const info = vi.spyOn(console, "log").mockImplementation(() => {});
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const { users } = getFixtures();
      const login = await SELF.fetch(`${productionOrigin}/api/v1/auth/login?probe=query-secret`, {
        method: "POST",
        headers: {
          Origin: productionOrigin,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ identifier: users.admin.loginId, password: testPassword }),
      });
      expect(login.status).toBe(200);
      const cookie = login.headers.get("set-cookie") ?? "";
      const token = cookie.match(/__Host-vasid=([^;]+)/)?.[1];
      expect(token).toBeTruthy();

      await SELF.fetch(`${productionOrigin}/api/v1/auth/me?probe=query-secret`, {
        headers: { Cookie: cookie },
      });
      await SELF.fetch(`${productionOrigin}/api/v1/__test/error`);

      const lines = [...info.mock.calls, ...errors.mock.calls]
        .flat()
        .filter((value): value is string => typeof value === "string");
      expect(lines.length).toBeGreaterThanOrEqual(3);
      for (const line of lines) {
        expect(line).not.toContain(testPassword);
        expect(line).not.toContain(token);
        expect(line).not.toContain(cookie);
        expect(line).not.toContain("query-secret");
      }

      const records = lines.map((line) => JSON.parse(line) as Record<string, unknown>);
      expect(records).toEqual(expect.arrayContaining([
        expect.objectContaining({
          method: "POST",
          path: "/api/v1/auth/login",
          status: 200,
          userId: null,
        }),
        expect.objectContaining({
          method: "GET",
          path: "/api/v1/auth/me",
          status: 200,
          userId: users.admin.id,
        }),
        expect.objectContaining({
          method: "GET",
          path: "/api/v1/__test/error",
          status: 500,
          errorName: "Error",
          errorMessage: "test-only internal failure",
        }),
      ]));
    } finally {
      vi.restoreAllMocks();
    }
  });

  it.each([undefined, "https://untrusted.example"])(
    "rejects POST requests with Origin %s",
    async (origin) => {
      const response = await SELF.fetch(`${productionOrigin}/api/v1/__test/origin`, {
        method: "POST",
        headers: origin ? { Origin: origin } : {},
      });

      expect(response.status).toBe(403);
      await expect(response.json()).resolves.toMatchObject({
        code: "FORBIDDEN",
        requestId: expect.any(String),
      });
    },
  );

  it("allows a POST with the exact configured Origin to reach the test route", async () => {
    const response = await SELF.fetch(`${productionOrigin}/api/v1/__test/origin`, {
      method: "POST",
      headers: { Origin: productionOrigin },
    });

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ data: { reached: true } });
  });

  it("adds the required security headers to API and static responses", async () => {
    const apiResponse = await SELF.fetch(`${productionOrigin}/api/v1/health`);
    const pageResponse = await SELF.fetch(`${productionOrigin}/students/123`);

    for (const response of [apiResponse, pageResponse]) {
      expect(response.headers.get("content-security-policy")).toContain(
        "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      );
      expect(response.headers.get("content-security-policy")).toContain(
        "font-src 'self' https://fonts.gstatic.com",
      );
      expect(response.headers.get("strict-transport-security")).toBe("max-age=31536000");
      expect(response.headers.get("x-content-type-options")).toBe("nosniff");
      expect(response.headers.get("referrer-policy")).toBe("strict-origin-when-cross-origin");
      expect(response.headers.get("permissions-policy")).toContain("camera=()");
    }

    expect(pageResponse.status).toBe(200);
  });

  it("serves the React entry point for a non-API deep link", async () => {
    const response = await SELF.fetch(`${productionOrigin}/students/123`);
    const body = await response.text();

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("text/html");
    expect(body).toContain('<div id="root"></div>');
  });
});

describe("host-only cookie helper", () => {
  it.each(["Domain", "domain", "DOMAIN"])(
    "rejects a %s attribute",
    (domainAttribute) => {
      const options: HostOnlyCookieOptions = {};
      Object.defineProperty(options, domainAttribute, { value: "example.com" });

      expect(() => hostOnlyCookie("__Host-session", "secret", options)).toThrow(/Domain/);
    },
  );

  it("emits the __Host- requirements", () => {
    expect(hostOnlyCookie("__Host-session", "secret")).toBe(
      "__Host-session=secret; Path=/; Secure; HttpOnly; SameSite=Lax",
    );
  });
});
