import { env } from "cloudflare:test";
import { describe, expect, it, vi } from "vitest";
import { hashPassword } from "../../../shared/password.js";
import type { WorkerBindings } from "../src/bindings.js";
import { createApp } from "../src/index.js";
import { createSession } from "../src/auth.js";
import { createAcademyEnrollmentCode, parseAcademyEnrollmentCode } from "../src/connectors/enrollment-code.js";
import { decryptConnectorToken, normalizeConnectorUrl } from "../src/connectors/security.js";
import { database, testOrigin, testPassword, testPepper } from "./helpers/fixtures.js";

function portalBindings(mode: "academy" | "prime"): WorkerBindings {
  return {
    ...env as WorkerBindings,
    APP_MODE: mode,
    APP_ORIGIN: "https://shauryaacademy.primesolutions.app",
    ACADEMY_CONNECTOR_TOKEN: "academy-connector-secret-used-only-in-tests-123",
  };
}

async function createPrimeSession(): Promise<string> {
  const id = `usr-prime-${crypto.randomUUID()}`;
  const now = new Date().toISOString();
  await database.prepare(
    `INSERT INTO users
     (id, role, login_id, name, password_hash, must_change_password, status,
      student_id, trainer_id, failed_attempts, locked_until, created_at, updated_at, portal_type)
     VALUES (?, 'admin', ?, 'Prime operator', ?, 0, 'active', NULL, NULL, 0, NULL, ?, ?, 'prime')`,
  ).bind(
    id,
    `prime-${crypto.randomUUID()}@example.test`,
    await hashPassword(testPassword, testPepper),
    now,
    now,
  ).run();
  const session = await createSession(database, id);
  return `__Host-vasid=${session.token}`;
}

async function createAcademyAdminSession(): Promise<string> {
  const id = `usr-academy-${crypto.randomUUID()}`;
  const now = new Date().toISOString();
  await database.prepare(
    `INSERT INTO users
     (id, role, login_id, name, password_hash, must_change_password, status,
      student_id, trainer_id, failed_attempts, locked_until, created_at, updated_at, portal_type)
     VALUES (?, 'admin', ?, 'Academy admin', ?, 0, 'active', NULL, NULL, 0, NULL, ?, ?, 'academy')`,
  ).bind(
    id,
    `academy-${crypto.randomUUID()}@example.test`,
    await hashPassword(testPassword, testPepper),
    now,
    now,
  ).run();
  const session = await createSession(database, id);
  return `__Host-vasid=${session.token}`;
}

async function request(
  app: ReturnType<typeof createApp>,
  path: string,
  bindings: WorkerBindings,
  options: { method?: string; cookie?: string; body?: unknown; origin?: string | null } = {},
): Promise<Response> {
  const headers = new Headers();
  if (options.cookie) headers.set("Cookie", options.cookie);
  if (options.body !== undefined) {
    headers.set("Content-Type", "application/json");
    if (options.origin !== null) headers.set("Origin", options.origin ?? bindings.APP_ORIGIN);
  }
  return await app.request(`${testOrigin}${path}`, {
    method: options.method ?? "GET",
    headers,
    ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
  }, bindings);
}

describe("Prime portal connector", () => {
  it("isolates Prime accounts to paper-setting APIs and encrypts academy tokens", async () => {
    const app = createApp();
    const cookie = await createPrimeSession();
    const primeBindings = portalBindings("prime");
    const academyBindings = portalBindings("academy");

    const login = await request(app, "/api/v1/auth/login", primeBindings, {
      method: "POST",
      body: { identifier: "not-used", password: testPassword },
    });
    expect(login.status).toBe(401);

    const blockedAcademyApi = await request(app, "/api/v1/students", primeBindings, { cookie });
    expect(blockedAcademyApi.status).toBe(404);
    const blockedPrimeApi = await request(app, "/api/v1/prime/academies", academyBindings, { cookie });
    expect(blockedPrimeApi.status).toBe(404);

    const token = "academy-connector-secret-used-only-in-tests-123";
    const added = await request(app, "/api/v1/prime/academies", primeBindings, {
      method: "POST",
      cookie,
      body: {
        name: "Pilot academy",
        baseUrl: "https://pilot.primesolutions.app",
        token,
      },
    });
    expect(added.status).toBe(201);
    const academy = await added.json() as { data: { id: string; name: string } };
    expect(academy.data.name).toBe("Pilot academy");
    const stored = await database.prepare(
      "SELECT token_ciphertext FROM prime_academies WHERE id = ?",
    ).bind(academy.data.id).first<{ token_ciphertext: string }>();
    expect(stored?.token_ciphertext).not.toContain(token);
    expect(stored?.token_ciphertext.startsWith("v1.")).toBe(true);
    expect(await decryptConnectorToken(
      stored!.token_ciphertext,
      primeBindings.CONNECTOR_ENCRYPTION_KEY,
    )).toBe(token);

    const listed = await request(app, "/api/v1/prime/academies", primeBindings, { cookie });
    expect(listed.status).toBe(200);
    expect(await listed.json()).toMatchObject({
      data: [{ id: academy.data.id, name: "Pilot academy" }],
    });
  });

  it("accepts a Prime login only on a Prime-mode portal", async () => {
    const app = createApp();
    const id = `usr-prime-login-${crypto.randomUUID()}`;
    const loginId = `prime-login-${crypto.randomUUID()}@example.test`;
    const now = new Date().toISOString();
    await database.prepare(
      `INSERT INTO users
       (id, role, login_id, name, password_hash, must_change_password, status,
        student_id, trainer_id, failed_attempts, locked_until, created_at, updated_at, portal_type)
       VALUES (?, 'admin', ?, 'Prime operator', ?, 0, 'active', NULL, NULL, 0, NULL, ?, ?, 'prime')`,
    ).bind(id, loginId, await hashPassword(testPassword, testPepper), now, now).run();
    const primeBindings = portalBindings("prime");
    const response = await request(app, "/api/v1/auth/login", primeBindings, {
      method: "POST",
      body: { identifier: loginId, password: testPassword },
    });
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ data: { user: { role: "prime" } } });

    const academyResponse = await request(app, "/api/v1/auth/login", portalBindings("academy"), {
      method: "POST",
      body: { identifier: loginId, password: testPassword },
    });
    expect(academyResponse.status).toBe(401);
  });

  it("issues short-lived Academy codes and allows each code to be claimed once", async () => {
    const app = createApp();
    const academyBindings = portalBindings("academy");
    const cookie = await createAcademyAdminSession();
    const issued = await request(app, "/api/v1/connector/invitations", academyBindings, {
      method: "POST",
      cookie,
      body: {},
    });
    expect(issued.status).toBe(201);
    const invitation = await issued.json() as {
      data: { code: string; academyName: string; academyCode: string; expiresAt: string };
    };
    expect(invitation.data.academyName).toBe("Shaurya Career Academy");
    expect(invitation.data.academyCode).toMatch(/^[A-F0-9]{12}$/);
    expect(Date.parse(invitation.data.expiresAt)).toBeGreaterThan(Date.now());
    const code = parseAcademyEnrollmentCode(invitation.data.code);
    expect(code.baseUrl).toBe(academyBindings.APP_ORIGIN);
    expect(code.invitationToken).toHaveLength(64);

    const claimed = await request(app, "/api/v1/connector/enroll", academyBindings, {
      method: "POST",
      body: { invitationToken: code.invitationToken },
      origin: null,
    });
    expect(claimed.status).toBe(200);
    expect(await claimed.json()).toMatchObject({
      data: {
        name: "Shaurya Career Academy",
        token: academyBindings.ACADEMY_CONNECTOR_TOKEN,
      },
    });

    const replay = await request(app, "/api/v1/connector/enroll", academyBindings, {
      method: "POST",
      body: { invitationToken: code.invitationToken },
      origin: null,
    });
    expect(replay.status).toBe(401);
  });

  it("issues local enrollment codes only for the local Vite origin in local mode", async () => {
    const app = createApp();
    const academyBindings: WorkerBindings = {
      ...portalBindings("academy"),
      APP_ENV: "local",
      APP_ORIGIN: "http://localhost:5173",
    };
    const cookie = await createAcademyAdminSession();
    const issued = await request(app, "/api/v1/connector/invitations", academyBindings, {
      method: "POST",
      cookie,
      body: {},
    });
    expect(issued.status).toBe(201);
    const invitation = await issued.json() as { data: { code: string } };
    expect(parseAcademyEnrollmentCode(invitation.data.code).baseUrl).toBe("http://localhost:5173");
  });

  it("accepts the permanent Academy Code as a local-only connector credential", async () => {
    const app = createApp();
    const academyCodeRow = await database.prepare(
      "SELECT academy_code AS academyCode FROM academy_profile WHERE id = 1",
    ).first<{ academyCode: string }>();
    if (!academyCodeRow) throw new Error("Academy profile fixture is missing");
    const submittedCode = academyCodeRow.academyCode.length === 12
      ? `${academyCodeRow.academyCode}F1C7`
      : academyCodeRow.academyCode;
    const academyBindings: WorkerBindings = {
      ...portalBindings("academy"),
      APP_ENV: "local",
    };
    const enrollment = await request(app, "/api/v1/connector/enroll", academyBindings, {
      method: "POST",
      body: { academyCode: submittedCode },
      origin: null,
    });
    expect(enrollment.status).toBe(200);
    expect(await enrollment.json()).toMatchObject({
      data: {
        name: "Shaurya Career Academy",
        token: academyBindings.ACADEMY_CONNECTOR_TOKEN,
      },
    });

    const productionAttempt = await request(app, "/api/v1/connector/enroll", {
      ...academyBindings,
      APP_ENV: "production",
    }, {
      method: "POST",
      body: { academyCode: academyCodeRow.academyCode },
      origin: null,
    });
    expect(productionAttempt.status).toBe(400);
  });

  it("explains that the permanent Academy Code cannot be used as a Prime connection code", () => {
    expect(() => parseAcademyEnrollmentCode("ABCDEF123456"))
      .toThrow("The permanent Academy Code is only an identifier");
    expect(() => parseAcademyEnrollmentCode("11E41CACDEF7F1C7"))
      .toThrow("The permanent Academy Code is only an identifier");
  });

  it("connects an academy by code and encrypts the returned connector token", async () => {
    const app = createApp();
    const cookie = await createPrimeSession();
    const primeBindings = portalBindings("prime");
    const connectorToken = "academy-connector-secret-used-only-in-tests-123";
    const code = createAcademyEnrollmentCode(
      "https://pilot.primesolutions.app",
      "a".repeat(64),
    );
    const fetchMock = vi.fn().mockResolvedValue(new Response(
      JSON.stringify({ data: { name: "Pilot academy", token: connectorToken } }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    ));
    vi.stubGlobal("fetch", fetchMock);
    try {
      const connected = await request(app, "/api/v1/prime/academies/connect", primeBindings, {
        method: "POST",
        cookie,
        body: { code },
      });
      expect(connected.status).toBe(201);
      expect(await connected.json()).toMatchObject({
        data: { name: "Pilot academy", active: true },
      });
      expect(fetchMock).toHaveBeenCalledWith(
        "https://pilot.primesolutions.app/api/v1/connector/enroll",
        expect.objectContaining({ method: "POST", redirect: "manual" }),
      );
      const stored = await database.prepare(
        "SELECT token_ciphertext FROM prime_academies WHERE base_url = ?",
      ).bind("https://pilot.primesolutions.app").first<{ token_ciphertext: string }>();
      expect(stored?.token_ciphertext).not.toContain(connectorToken);
      expect(await decryptConnectorToken(
        stored!.token_ciphertext,
        primeBindings.CONNECTOR_ENCRYPTION_KEY,
      )).toBe(connectorToken);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("does not follow redirects during academy enrollment", async () => {
    const app = createApp();
    const cookie = await createPrimeSession();
    const code = createAcademyEnrollmentCode(
      "https://redirect.primesolutions.app",
      "c".repeat(64),
    );
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, {
      status: 302,
      headers: { Location: "https://outside.example/" },
    }));
    vi.stubGlobal("fetch", fetchMock);
    try {
      const response = await request(app, "/api/v1/prime/academies/connect", portalBindings("prime"), {
        method: "POST",
        cookie,
        body: { code },
      });
      expect(response.status).toBe(500);
      expect(await response.json()).toMatchObject({
        message: "Academy connector returned a redirect response",
      });
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(fetchMock).toHaveBeenCalledWith(
        "https://redirect.primesolutions.app/api/v1/connector/enroll",
        expect.objectContaining({ method: "POST", redirect: "manual" }),
      );
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("connects with the permanent Academy Code only when Prime is in local mode", async () => {
    const app = createApp();
    const cookie = await createPrimeSession();
    const academyCodeRow = await database.prepare(
      "SELECT academy_code AS academyCode FROM academy_profile WHERE id = 1",
    ).first<{ academyCode: string }>();
    if (!academyCodeRow) throw new Error("Academy profile fixture is missing");
    const academyCode = academyCodeRow.academyCode;
    const fetchMock = vi.fn().mockResolvedValue(new Response(
      JSON.stringify({
        data: {
          name: "Local academy",
          token: "academy-connector-secret-used-only-in-tests-123",
        },
      }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    ));
    vi.stubGlobal("fetch", fetchMock);
    try {
      const productionAttempt = await request(app, "/api/v1/prime/academies/connect", {
        ...portalBindings("prime"),
        APP_ENV: "production",
      }, { method: "POST", cookie, body: { code: academyCode } });
      expect(productionAttempt.status).toBe(400);
      expect(fetchMock).not.toHaveBeenCalled();

      const localAttempt = await request(app, "/api/v1/prime/academies/connect", {
        ...portalBindings("prime"),
        APP_ENV: "local",
      }, { method: "POST", cookie, body: { code: academyCode } });
      expect(localAttempt.status).toBe(201);
      expect(fetchMock).toHaveBeenCalledWith(
        "http://127.0.0.1:5173/api/v1/connector/enroll",
        expect.objectContaining({
          method: "POST",
          redirect: "manual",
          body: JSON.stringify({ academyCode }),
        }),
      );
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("only registers HTTPS academy subdomains controlled by Prime Solutions", () => {
    expect(normalizeConnectorUrl("https://academy.primesolutions.app"))
      .toBe("https://academy.primesolutions.app");
    expect(() => normalizeConnectorUrl("http://academy.primesolutions.app")).toThrow();
    expect(() => normalizeConnectorUrl("https://localhost")).toThrow();
    expect(() => normalizeConnectorUrl("https://outside.example")).toThrow();
  });

  it("allows only the Vite localhost origin for explicitly local connectors", () => {
    expect(normalizeConnectorUrl("http://localhost:5173", true))
      .toBe("http://localhost:5173");
    expect(normalizeConnectorUrl("http://127.0.0.1:5173", true))
      .toBe("http://127.0.0.1:5173");
    expect(() => normalizeConnectorUrl("http://localhost:5173")).toThrow();
    expect(() => normalizeConnectorUrl("http://localhost:8787", true)).toThrow();
    expect(() => normalizeConnectorUrl("http://outside.example:5173", true)).toThrow();
  });
});
