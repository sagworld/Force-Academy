import { env as workerEnv, SELF } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { createSession } from "../src/auth.js";
import { createApp } from "../src/index.js";
import {
  database,
  getFixtures,
  testOrigin,
  testPassword,
  testPepper,
} from "./helpers/fixtures.js";
import {
  expectRoleMatrix,
  type MatrixActor,
  type RoleMatrixStatuses,
} from "./helpers/role-matrix.js";

const apiOrigin = testOrigin;
const allAllowed: RoleMatrixStatuses = {
  unauthenticated: 200,
  admin: 200,
  teacher: 200,
  student: 200,
};

function headersFor(actor: MatrixActor, origin: string | null = apiOrigin): Headers {
  const headers = new Headers();
  if (origin !== null) headers.set("Origin", origin);
  if (actor.cookie) headers.set("Cookie", actor.cookie);
  return headers;
}

function apiRequest(
  path: string,
  actor: MatrixActor = { role: "unauthenticated" },
  options: { method?: string; body?: unknown; origin?: string | null } = {},
): Promise<Response> {
  const headers = headersFor(
    actor,
    options.origin === undefined ? apiOrigin : options.origin,
  );
  const init: RequestInit = {
    method: options.method ?? "GET",
    headers,
  };
  if (options.body !== undefined) {
    headers.set("Content-Type", "application/json");
    init.body = JSON.stringify(options.body);
  }
  return SELF.fetch(`${apiOrigin}${path}`, init);
}

describe("B1b authentication and academy profile", () => {
  it("allows login for each role and returns a host-only no-store session cookie", async () => {
    const { actors, users } = getFixtures();
    const statuses: RoleMatrixStatuses = {
      unauthenticated: 200,
      admin: 200,
      teacher: 200,
      student: 200,
    };
    await expectRoleMatrix(actors, statuses, (actor) =>
      apiRequest(
        "/api/v1/auth/login",
        actor,
        {
          method: "POST",
          body: { identifier: users.admin.loginId, password: testPassword },
        },
      ),
    );

    const response = await apiRequest("/api/v1/auth/login", { role: "unauthenticated" }, {
      method: "POST",
      body: { identifier: users.admin.loginId, password: testPassword },
    });
    const cookie = response.headers.get("set-cookie") ?? "";
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(cookie).toMatch(/^__Host-vasid=[A-Za-z0-9_-]{43};/);
    expect(cookie).toContain("Path=/");
    expect(cookie).toContain("Secure");
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("SameSite=Lax");
    expect(cookie).toContain("Max-Age=604800");
    expect(cookie.toLowerCase()).not.toContain("domain=");
    const responseText = await response.text();
    expect(responseText).not.toContain(testPassword);
    expect(responseText).not.toContain("password_hash");
  });

  it("returns the same generic response for wrong, unknown, locked, and disabled accounts", async () => {
    const { users } = getFixtures();
    const wrong = await apiRequest("/api/v1/auth/login", undefined, {
      method: "POST",
      body: { identifier: users.admin.loginId, password: "wrong-password-17" },
    });
    expect(wrong.headers.get("cache-control")).toBe("no-store");
    const unknown = await apiRequest("/api/v1/auth/login", undefined, {
      method: "POST",
      body: { identifier: "unknown@example.test", password: testPassword },
    });
    const locked = await apiRequest("/api/v1/auth/login", undefined, {
      method: "POST",
      body: { identifier: users.teacher.loginId, password: testPassword },
    });
    await database
      .prepare("UPDATE users SET locked_until = ? WHERE id = ?")
      .bind(new Date(Date.now() + 10 * 60 * 1000).toISOString(), users.teacher.id)
      .run();
    const lockedResponse = await apiRequest("/api/v1/auth/login", undefined, {
      method: "POST",
      body: { identifier: users.teacher.loginId, password: testPassword },
    });
    await database.prepare("UPDATE users SET status = 'disabled' WHERE id = ?")
      .bind(users.student.id).run();
    const disabled = await apiRequest("/api/v1/auth/login", undefined, {
      method: "POST",
      body: { identifier: users.student.loginId, password: testPassword },
    });

    const bodies = await Promise.all(
      [wrong, unknown, lockedResponse, disabled].map(async (response) => ({
        status: response.status,
        body: await response.json(),
      })),
    );
    expect(bodies.map(({ status }) => status)).toEqual([401, 401, 401, 401]);
    for (const { body } of bodies) {
      expect(body).toMatchObject({
        code: "UNAUTHENTICATED",
        message: "Invalid credentials or account temporarily locked",
        requestId: expect.any(String),
      });
    }
    expect(locked.status).toBe(200);
  });

  it("locks on the fifth consecutive failure and unlocks after the lock expires", async () => {
    const { users } = getFixtures();
    const before = Date.now();
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const response = await apiRequest("/api/v1/auth/login", undefined, {
        method: "POST",
        body: { identifier: users.admin.loginId, password: "incorrect-password" },
      });
      expect(response.status).toBe(401);
    }

    const lockedUser = await database
      .prepare("SELECT failed_attempts, locked_until FROM users WHERE id = ?")
      .bind(users.admin.id)
      .first<{ failed_attempts: number; locked_until: string | null }>();
    expect(lockedUser?.failed_attempts).toBe(5);
    expect(lockedUser?.locked_until).not.toBeNull();
    const lockDuration = Date.parse(lockedUser!.locked_until!) - before;
    expect(lockDuration).toBeGreaterThanOrEqual(15 * 60 * 1000);
    expect(lockDuration).toBeLessThan(15 * 60 * 1000 + 5000);

    const blocked = await apiRequest("/api/v1/auth/login", undefined, {
      method: "POST",
      body: { identifier: users.admin.loginId, password: testPassword },
    });
    expect(blocked.status).toBe(401);
    await database.prepare("UPDATE users SET locked_until = ? WHERE id = ?")
      .bind(new Date(Date.now() - 1000).toISOString(), users.admin.id).run();
    const unlocked = await apiRequest("/api/v1/auth/login", undefined, {
      method: "POST",
      body: { identifier: users.admin.loginId, password: testPassword },
    });
    expect(unlocked.status).toBe(200);
  });

  it("requires a valid session and removes expired idle, absolute, and unknown sessions", async () => {
    const { users } = getFixtures();
    const idleCutoff = new Date(Date.now() - 8 * 60 * 60 * 1000 - 1000).toISOString();
    await database
      .prepare("UPDATE sessions SET last_seen_at = ?, expires_at = ? WHERE user_id = ?")
      .bind(idleCutoff, new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(), users.admin.id)
      .run();
    const idleResponse = await apiRequest("/api/v1/auth/me", {
      role: "admin",
      cookie: users.admin.cookie,
    });
    expect(idleResponse.status).toBe(401);
    expect(idleResponse.headers.get("set-cookie")).toContain("Max-Age=0");
    const idleCount = await database
      .prepare("SELECT COUNT(*) AS count FROM sessions WHERE user_id = ?")
      .bind(users.admin.id)
      .first<{ count: number }>();
    expect(idleCount?.count).toBe(0);

    await database
      .prepare("UPDATE sessions SET last_seen_at = ?, expires_at = ? WHERE user_id = ?")
      .bind(new Date().toISOString(), new Date(Date.now() - 1000).toISOString(), users.teacher.id)
      .run();
    const absoluteResponse = await apiRequest("/api/v1/auth/me", {
      role: "teacher",
      cookie: users.teacher.cookie,
    });
    expect(absoluteResponse.status).toBe(401);
    const absoluteCount = await database
      .prepare("SELECT COUNT(*) AS count FROM sessions WHERE user_id = ?")
      .bind(users.teacher.id)
      .first<{ count: number }>();
    expect(absoluteCount?.count).toBe(0);
    const unknownResponse = await apiRequest("/api/v1/auth/me", {
      role: "student",
      cookie: `__Host-vasid=${"A".repeat(43)}`,
    });
    expect(unknownResponse.status).toBe(401);
  });

  it("throttles last_seen_at writes to once per ten minutes", async () => {
    const { users } = getFixtures();
    const oldTime = new Date(Date.now() - 11 * 60 * 1000).toISOString();
    await database
      .prepare("UPDATE sessions SET last_seen_at = ?, updated_at = ? WHERE user_id = ?")
      .bind(oldTime, oldTime, users.admin.id)
      .run();

    const first = await apiRequest("/api/v1/auth/me", {
      role: "admin",
      cookie: users.admin.cookie,
    });
    expect(first.status).toBe(200);
    const afterFirst = await database
      .prepare("SELECT last_seen_at FROM sessions WHERE user_id = ?")
      .bind(users.admin.id)
      .first<{ last_seen_at: string }>();
    expect(afterFirst?.last_seen_at).not.toBe(oldTime);

    const second = await apiRequest("/api/v1/auth/me", {
      role: "admin",
      cookie: users.admin.cookie,
    });
    expect(second.status).toBe(200);
    const afterSecond = await database
      .prepare("SELECT last_seen_at FROM sessions WHERE user_id = ?")
      .bind(users.admin.id)
      .first<{ last_seen_at: string }>();
    expect(afterSecond?.last_seen_at).toBe(afterFirst?.last_seen_at);
  });

  it("supports logout for all roles and rejects the revoked sessions", async () => {
    const { actors, users } = getFixtures();
    let adminResponse: Response | undefined;
    await expectRoleMatrix(
      actors,
      { unauthenticated: 401, admin: 200, teacher: 200, student: 200 },
      async (actor) => {
        const response = await apiRequest("/api/v1/auth/logout", actor, { method: "POST" });
        if (actor.role === "admin") adminResponse = response;
        return response;
      },
    );
    expect(adminResponse?.headers.get("set-cookie")).toContain("Max-Age=0");
    const revoked = await apiRequest("/api/v1/auth/me", {
      role: "admin",
      cookie: users.admin.cookie,
    });
    expect(revoked.status).toBe(401);
  });

  it("changes passwords for signed-in roles and revokes other sessions only", async () => {
    const { actors, users } = getFixtures();
    await expectRoleMatrix(
      actors,
      { unauthenticated: 401, admin: 200, teacher: 200, student: 200 },
      (actor) =>
        apiRequest("/api/v1/auth/change-password", actor, {
          method: "POST",
          body: {
            currentPassword: testPassword,
            newPassword: `${actor.role}-new-password`,
          },
        }),
    );

    const additionalSession = await database
      .prepare("SELECT token_hash FROM sessions WHERE user_id = ?")
      .bind(users.admin.id)
      .first<{ token_hash: string }>();
    expect(additionalSession).not.toBeNull();

    const samePassword = await apiRequest("/api/v1/auth/change-password", {
      role: "admin",
      cookie: users.admin.cookie,
    }, {
      method: "POST",
      body: { currentPassword: "admin-new-password", newPassword: "admin-new-password" },
    });
    expect(samePassword.status).toBe(400);

    const secondSession = await createSession(database, users.admin.id);
    const changed = await apiRequest("/api/v1/auth/change-password", {
      role: "admin",
      cookie: users.admin.cookie,
    }, {
      method: "POST",
      body: { currentPassword: "admin-new-password", newPassword: "admin-next-password" },
    });
    expect(changed.status).toBe(200);
    expect((await apiRequest("/api/v1/auth/me", {
      role: "admin",
      cookie: users.admin.cookie,
    })).status).toBe(200);
    expect((await apiRequest("/api/v1/auth/me", {
      role: "admin",
      cookie: `__Host-vasid=${secondSession.token}`,
    })).status).toBe(401);
  });

  it("allows only admins to reset passwords and returns a one-time temporary password", async () => {
    const { actors, target } = getFixtures();
    let adminResponse: Response | undefined;
    await expectRoleMatrix(
      actors,
      { unauthenticated: 401, admin: 200, teacher: 403, student: 403 },
      async (actor) => {
        const response = await apiRequest(
          `/api/v1/users/${target.id}/reset-password`,
          actor,
          { method: "POST" },
        );
        if (actor.role === "admin") adminResponse = response;
        return response;
      },
    );
    const body: unknown = await adminResponse!.json();
    if (
      !body ||
      typeof body !== "object" ||
      !("data" in body) ||
      !body.data ||
      typeof body.data !== "object" ||
      !("temporaryPassword" in body.data) ||
      typeof body.data.temporaryPassword !== "string"
    ) {
      throw new Error("Reset-password response did not contain a temporary password");
    }
    const temporaryPassword = body.data.temporaryPassword;
    expect(adminResponse!.headers.get("cache-control")).toBe("no-store");
    expect(temporaryPassword).toMatch(/^[ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789]{12}$/);
    const login = await apiRequest("/api/v1/auth/login", undefined, {
      method: "POST",
      body: { identifier: target.loginId, password: temporaryPassword },
    });
    expect(login.status).toBe(200);
    expect((await apiRequest("/api/v1/auth/me", {
      role: "student",
      cookie: target.cookie,
    })).status).toBe(401);
    const cookie = login.headers.get("set-cookie")?.split(";")[0];
    expect(cookie).toBeTruthy();
    expect((await apiRequest("/api/v1/auth/me", {
      role: "student",
      cookie: cookie!,
    })).status).toBe(200);
    const targetState = await database
      .prepare("SELECT must_change_password FROM users WHERE id = ?")
      .bind(target.id)
      .first<{ must_change_password: number }>();
    expect(targetState?.must_change_password).toBe(1);
    expect(JSON.stringify(body)).not.toContain("password_hash");
  });

  it("enforces the must-change-password gate and permits only its three exceptions", async () => {
    const { target } = getFixtures();
    await database.prepare("UPDATE users SET must_change_password = 1 WHERE id = ?")
      .bind(target.id).run();
    const identity = { role: "student" as const, cookie: target.cookie };

    expect((await apiRequest("/api/v1/auth/me", identity)).status).toBe(200);
    const blocked = await apiRequest("/api/v1/academy-profile", identity);
    expect(blocked.status).toBe(403);
    await expect(blocked.json()).resolves.toMatchObject({
      code: "FORBIDDEN",
      details: { reason: "PASSWORD_CHANGE_REQUIRED" },
    });
    expect((await apiRequest("/api/v1/auth/change-password", identity, {
      method: "POST",
      body: { currentPassword: testPassword, newPassword: "first-new-password" },
    })).status).toBe(200);
    expect((await apiRequest("/api/v1/academy-profile", identity)).status).toBe(200);
    expect((await apiRequest("/api/v1/auth/logout", identity, { method: "POST" })).status).toBe(
      200,
    );
  });

  it("returns only public branding fields and requires authentication for the profile", async () => {
    const { actors } = getFixtures();
    await expectRoleMatrix(actors, allAllowed, (actor) =>
      apiRequest("/api/v1/public/branding", actor),
    );
    const branding = await apiRequest("/api/v1/public/branding");
    await expect(branding.json()).resolves.toEqual({
      data: { name: "Shaurya Career Academy", subtitle: "", instagramId: "", hasLogo: false },
    });

    await expectRoleMatrix(
      actors,
      { unauthenticated: 401, admin: 200, teacher: 200, student: 200 },
      (actor) => apiRequest("/api/v1/academy-profile", actor),
    );
  });

  it("allows only admins to update the profile and validates attached file references", async () => {
    const { actors } = getFixtures();
    const body = {
      name: "Shaurya Career Academy",
      subtitle: "Learning for every goal",
      address: "Pune",
      phone: "1234567890",
      email: "hello@example.test",
      instagramId: "@shaurya_academy",
      settings: { resultThresholds: { excellent: 90, good: 65 } },
    };
    await expectRoleMatrix(
      actors,
      { unauthenticated: 401, admin: 200, teacher: 403, student: 403 },
      (actor) =>
        apiRequest("/api/v1/academy-profile", actor, {
          method: "PUT",
          body,
        }),
    );

    const profile = await apiRequest("/api/v1/academy-profile", {
      role: "admin",
      cookie: getFixtures().users.admin.cookie,
    });
    const profileBody = await profile.json() as {
      data: { academyCode: string; name: string; subtitle: string; address: string; instagramId: string; settings: unknown };
    };
    expect(profileBody.data.academyCode).toMatch(/^[A-F0-9]{12}$/);
    expect(profileBody).toMatchObject({
      data: {
        name: body.name,
        subtitle: body.subtitle,
        address: body.address,
        instagramId: body.instagramId,
        settings: body.settings,
      },
    });
    const publicAfterUpdate = await apiRequest("/api/v1/public/branding");
    await expect(publicAfterUpdate.json()).resolves.toEqual({
      data: {
        name: body.name,
        subtitle: body.subtitle,
        instagramId: body.instagramId,
        hasLogo: false,
      },
    });
    const fieldsOnly = await apiRequest("/api/v1/academy-profile", {
      role: "admin",
      cookie: getFixtures().users.admin.cookie,
    }, {
      method: "PUT",
      body: { ...body, name: "Fields-only update", settings: undefined },
    });
    expect(fieldsOnly.status).toBe(200);
    const updatedProfile = await apiRequest("/api/v1/academy-profile", {
      role: "admin",
      cookie: getFixtures().users.admin.cookie,
    });
    await expect(updatedProfile.json()).resolves.toMatchObject({
      data: {
        name: "Fields-only update",
        settings: body.settings,
        academyCode: profileBody.data.academyCode,
      },
    });
    const invalid = await apiRequest("/api/v1/academy-profile", {
      role: "admin",
      cookie: getFixtures().users.admin.cookie,
    }, {
      method: "PUT",
      body: { ...body, logoFileId: "file_123" },
    });
    expect(invalid.status).toBe(400);

    const immutableCode = await apiRequest("/api/v1/academy-profile", {
      role: "admin",
      cookie: getFixtures().users.admin.cookie,
    }, {
      method: "PUT",
      body: { ...body, academyCode: "ACA-00000000000000000000000000000000" },
    });
    expect(immutableCode.status).toBe(400);
  });

  it("checks Origin on every POST route", async () => {
    const { users, target } = getFixtures();
    const requests: Array<{ path: string; actor: MatrixActor }> = [
      {
        path: "/api/v1/auth/login",
        actor: { role: "unauthenticated" },
      },
      { path: "/api/v1/auth/logout", actor: { role: "admin", cookie: users.admin.cookie } },
      {
        path: "/api/v1/auth/change-password",
        actor: { role: "admin", cookie: users.admin.cookie },
      },
      {
        path: `/api/v1/users/${target.id}/reset-password`,
        actor: { role: "admin", cookie: users.admin.cookie },
      },
      { path: "/api/v1/courses", actor: { role: "admin", cookie: users.admin.cookie } },
      { path: "/api/v1/trainers", actor: { role: "admin", cookie: users.admin.cookie } },
      { path: "/api/v1/batches", actor: { role: "admin", cookie: users.admin.cookie } },
      { path: "/api/v1/students", actor: { role: "admin", cookie: users.admin.cookie } },
      { path: "/api/v1/notices", actor: { role: "admin", cookie: users.admin.cookie } },
      { path: "/api/v1/facilities", actor: { role: "admin", cookie: users.admin.cookie } },
      { path: "/api/v1/timetable", actor: { role: "admin", cookie: users.admin.cookie } },
      {
        path: `/api/v1/students/${users.student.studentId}/reset-password`,
        actor: { role: "admin", cookie: users.admin.cookie },
      },
      {
        path: `/api/v1/trainers/${users.teacher.trainerId}/reset-password`,
        actor: { role: "admin", cookie: users.admin.cookie },
      },
      {
        path: `/api/v1/courses/${getFixtures().courseId}/restore`,
        actor: { role: "admin", cookie: users.admin.cookie },
      },
      {
        path: `/api/v1/trainers/${users.teacher.trainerId}/restore`,
        actor: { role: "admin", cookie: users.admin.cookie },
      },
      {
        path: `/api/v1/batches/${getFixtures().batchId}/restore`,
        actor: { role: "admin", cookie: users.admin.cookie },
      },
      {
        path: `/api/v1/students/${users.student.studentId}/restore`,
        actor: { role: "admin", cookie: users.admin.cookie },
      },
      {
        path: "/api/v1/academy-profile",
        actor: { role: "admin", cookie: users.admin.cookie },
      },
    ];
    for (const { path, actor } of requests) {
      for (const origin of [null, "https://untrusted.example"]) {
        const response = await apiRequest(path, actor, { method: "POST", origin });
        expect(response.status, `${path} with Origin ${origin}`).toBe(403);
        if (path.includes("/auth/") || path.endsWith("/reset-password")) {
          expect(response.headers.get("cache-control")).toBe("no-store");
        }
      }
    }
  });

  it("returns generic INTERNAL when PEPPER is missing and audits actions without password material", async () => {
    const { users } = getFixtures();
    const pepperlessApp = createApp();
    const response = await pepperlessApp.request(
      `${apiOrigin}/api/v1/auth/login`,
      {
        method: "POST",
        headers: { Origin: apiOrigin, "Content-Type": "application/json" },
        body: JSON.stringify({ identifier: users.admin.loginId, password: testPassword }),
      },
      {
        DB: workerEnv.DB,
        FILES: workerEnv.FILES,
        ASSETS: workerEnv.ASSETS,
        APP_ENV: "production",
        APP_ORIGIN: apiOrigin,
        TIMEZONE: "Asia/Kolkata",
      },
    );
    expect(response.status).toBe(500);
    await expect(response.json()).resolves.toMatchObject({
      code: "INTERNAL",
      message: "An unexpected error occurred",
    });

    const start = new Date(Date.now() - 1000).toISOString();
    const failed = await apiRequest("/api/v1/auth/login", undefined, {
      method: "POST",
      body: { identifier: users.admin.loginId, password: "incorrect-password" },
    });
    expect(failed.status).toBe(401);
    const rows = await database
      .prepare(
        `SELECT action, details FROM audit_log
         WHERE at >= ? AND action IN ('login_failure', 'login_success')`,
      )
      .bind(start)
      .all<{ action: string; details: string }>();
    expect(rows.results.some((row) => row.action === "login_failure")).toBe(true);
    const failure = rows.results.find((row) => row.action === "login_failure");
    expect(JSON.parse(failure!.details)).toEqual({ attempted_login_id: users.admin.loginId });
    expect(rows.results.some((row) => row.details.includes(testPassword))).toBe(false);
    expect(rows.results.some((row) => /password_hash|temporaryPassword/i.test(row.details))).toBe(false);
  });

  it("writes append-only audit entries for auth and profile changes without secrets", async () => {
    const { users, target } = getFixtures();
    const start = new Date(Date.now() - 1000).toISOString();
    await apiRequest("/api/v1/auth/login", undefined, {
      method: "POST",
      body: { identifier: users.admin.loginId, password: "incorrect-password" },
    });
    await apiRequest("/api/v1/auth/login", undefined, {
      method: "POST",
      body: { identifier: users.admin.loginId, password: testPassword },
    });
    await apiRequest("/api/v1/auth/logout", {
      role: "student",
      cookie: users.student.cookie,
    }, { method: "POST" });
    await apiRequest("/api/v1/auth/change-password", {
      role: "teacher",
      cookie: users.teacher.cookie,
    }, {
      method: "POST",
      body: { currentPassword: testPassword, newPassword: "teacher-next-password" },
    });
    const reset = await apiRequest(`/api/v1/users/${target.id}/reset-password`, {
      role: "admin",
      cookie: users.admin.cookie,
    }, { method: "POST" });
    const resetBody: unknown = await reset.json();
    const profileUpdate = await apiRequest("/api/v1/academy-profile", {
      role: "admin",
      cookie: users.admin.cookie,
    }, {
      method: "PUT",
      body: {
        name: "Audit Academy",
        subtitle: "",
        address: "",
        phone: "",
        email: "audit@example.test",
        settings: { resultThresholds: { excellent: 85, good: 60 } },
      },
    });
    expect(profileUpdate.status).toBe(200);

    const rows = await database
      .prepare(
        `SELECT id, action, details FROM audit_log
         WHERE at >= ? AND (
           actor_user_id IN (?, ?, ?) OR
           (action = 'login_failure' AND json_extract(details, '$.attempted_login_id') = ?)
         )`,
      )
      .bind(start, users.admin.id, users.teacher.id, users.student.id, users.admin.loginId)
      .all<{ id: string; action: string; details: string }>();
    const actions = rows.results.map((row) => row.action);
    for (const action of [
      "login_success",
      "login_failure",
      "logout",
      "password_changed",
      "password_reset",
      "profile_updated",
    ]) {
      expect(actions).toContain(action);
    }

    const failure = rows.results.find((row) => row.action === "login_failure");
    expect(JSON.parse(failure!.details)).toEqual({ attempted_login_id: users.admin.loginId });
    const resetPassword =
      resetBody &&
      typeof resetBody === "object" &&
      "data" in resetBody &&
      resetBody.data &&
      typeof resetBody.data === "object" &&
      "temporaryPassword" in resetBody.data
        ? resetBody.data.temporaryPassword
        : undefined;
    for (const row of rows.results) {
      expect(row.details).not.toContain(testPassword);
      expect(row.details).not.toContain("password_hash");
      if (typeof resetPassword === "string") {
        expect(row.details).not.toContain(resetPassword);
      }
    }

    const auditId = rows.results[0]?.id;
    expect(auditId).toBeTruthy();
    await expect(
      database.prepare("UPDATE audit_log SET action = 'tampered' WHERE id = ?").bind(auditId).run(),
    ).rejects.toThrow(/append-only/);
    await expect(
      database.prepare("DELETE FROM audit_log WHERE id = ?").bind(auditId).run(),
    ).rejects.toThrow(/append-only/);
  });
});
