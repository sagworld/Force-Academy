import { env as workerEnv, SELF } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { hostOnlyCookie, type HostOnlyCookieOptions } from "../../../shared/cookies.js";
import { createApp } from "../src/index.js";
import type { WorkerBindings } from "../src/bindings.js";

declare module "cloudflare:test" {
  interface ProvidedEnv extends WorkerBindings {}
}

const productionOrigin = "https://shauryaacademy.primesolutions.app";

function testBindings(overrides: Partial<WorkerBindings> = {}): WorkerBindings {
  return {
    DB: workerEnv.DB,
    FILES: workerEnv.FILES,
    ASSETS: workerEnv.ASSETS,
    APP_ENV: "production",
    APP_ORIGIN: productionOrigin,
    TIMEZONE: "Asia/Kolkata",
    TEST_ROUTES: "true",
    ...overrides,
  };
}

describe("Worker API and static assets", () => {
  it("reports health after querying D1", async () => {
    const response = await SELF.fetch(`${productionOrigin}/api/v1/health`);

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      data: { status: "ok", env: "production", db: "ok" },
    });
  });

  it("returns a JSON 404 for unknown API routes", async () => {
    const response = await SELF.fetch(`${productionOrigin}/api/v1/missing`);

    expect(response.status).toBe(404);
    const body = await response.json();
    expect(body).toMatchObject({
      code: "NOT_FOUND",
      message: "API route not found",
      requestId: expect.any(String),
    });
    expect(response.headers.get("content-type")).toContain("application/json");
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

  it("returns the standard JSON 404 when the benchmark flag is absent", async () => {
    const response = await createApp().request(
      `${productionOrigin}/api/v1/_bench/hash`,
      { method: "POST", headers: { Origin: productionOrigin } },
      testBindings(),
    );

    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toMatchObject({
      code: "NOT_FOUND",
      message: "API route not found",
      requestId: expect.any(String),
    });
  });

  it("runs the temporary benchmark when enabled and a pepper is configured", async () => {
    const response = await createApp().request(
      `${productionOrigin}/api/v1/_bench/hash`,
      { method: "POST", headers: { Origin: productionOrigin } },
      testBindings({ ENABLE_BENCH: "true", PEPPER: "test-only-pepper" }),
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ data: { ok: true } });
  });

  it("returns a generic INTERNAL error when the benchmark pepper is missing", async () => {
    const response = await createApp().request(
      `${productionOrigin}/api/v1/_bench/hash`,
      { method: "POST", headers: { Origin: productionOrigin } },
      testBindings({ ENABLE_BENCH: "true" }),
    );

    expect(response.status).toBe(500);
    const body = await response.json();
    expect(body).toMatchObject({
      code: "INTERNAL",
      message: "An unexpected error occurred",
      requestId: expect.any(String),
    });
    expect(body).not.toHaveProperty("details");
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
