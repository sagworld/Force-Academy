import { SELF } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { getFixtures, testOrigin } from "./helpers/fixtures.js";
import { expectRoleMatrix, type MatrixActor } from "./helpers/role-matrix.js";
import { database } from "./helpers/fixtures.js";

function actorFor(role: "admin" | "teacher" | "student"): MatrixActor {
  const actor = getFixtures().actors.find((item) => item.role === role);
  if (!actor) throw new Error(`Missing ${role} fixture`);
  return actor;
}

function apiRequest(
  path: string,
  actor: MatrixActor = { role: "unauthenticated" },
  options: { method?: string; body?: unknown } = {},
): Promise<Response> {
  const headers = new Headers({ Origin: testOrigin });
  if (actor.cookie) headers.set("Cookie", actor.cookie);
  const init: RequestInit = { method: options.method ?? "GET", headers };
  if (options.body !== undefined) {
    headers.set("Content-Type", "application/json");
    init.body = JSON.stringify(options.body);
  }
  return SELF.fetch(`${testOrigin}${path}`, init);
}

async function responseData(response: Response): Promise<Record<string, unknown>> {
  const body = await response.json() as { data: Record<string, unknown> };
  return body.data;
}

function admissionBody(overrides: Record<string, unknown> = {}) {
  const fixtures = getFixtures();
  return {
    name: `Applicant ${crypto.randomUUID()}`,
    phone: "9876543210",
    email: "applicant@example.test",
    parentPhone: "9876543211",
    courseId: fixtures.courseId,
    batchId: fixtures.batchId,
    courseFeePaise: 125000,
    appliedOn: "2026-12-01",
    ...overrides,
  };
}

describe("B3 admissions APIs", () => {
  it("restricts every admission endpoint to admins", async () => {
    const admin = actorFor("admin");
    const created = await apiRequest("/api/v1/admissions", admin, {
      method: "POST",
      body: admissionBody(),
    });
    const admissionId = String((await responseData(created)).id);
    const approvedAdmission = await apiRequest("/api/v1/admissions", admin, {
      method: "POST",
      body: admissionBody({ name: `Approve role ${crypto.randomUUID()}` }),
    });
    const approvedId = String((await responseData(approvedAdmission)).id);

    await expectRoleMatrix(getFixtures().actors, {
      unauthenticated: 401, admin: 200, teacher: 403, student: 403,
    }, (actor) => apiRequest("/api/v1/admissions", actor));
    await expectRoleMatrix(getFixtures().actors, {
      unauthenticated: 401, admin: 200, teacher: 403, student: 403,
    }, (actor) => apiRequest(`/api/v1/admissions/${admissionId}`, actor));
    await expectRoleMatrix(getFixtures().actors, {
      unauthenticated: 401, admin: 201, teacher: 403, student: 403,
    }, (actor) => apiRequest("/api/v1/admissions", actor, {
      method: "POST",
      ...(actor.role === "admin" ? { body: admissionBody() } : {}),
    }));
    await expectRoleMatrix(getFixtures().actors, {
      unauthenticated: 401, admin: 200, teacher: 403, student: 403,
    }, (actor) => apiRequest(`/api/v1/admissions/${admissionId}`, actor, {
      method: "PUT",
      ...(actor.role === "admin" ? { body: { status: "Reviewing" } } : {}),
    }));
    await expectRoleMatrix(getFixtures().actors, {
      unauthenticated: 401, admin: 200, teacher: 403, student: 403,
    }, (actor) => apiRequest(`/api/v1/admissions/${approvedId}/approve`, actor, {
      method: "POST",
    }));

    const deletable = await apiRequest("/api/v1/admissions", admin, {
      method: "POST",
      body: admissionBody({ name: `Delete role ${crypto.randomUUID()}` }),
    });
    const deletableId = String((await responseData(deletable)).id);
    await expectRoleMatrix(getFixtures().actors, {
      unauthenticated: 401, admin: 204, teacher: 403, student: 403,
    }, (actor) => apiRequest(`/api/v1/admissions/${deletableId}`, actor, {
      method: "DELETE",
    }));
  });

  it("generates admission codes and enforces the allowed review and rejection transitions", async () => {
    const admin = actorFor("admin");
    const beforeStudents = await database.prepare("SELECT COUNT(*) AS count FROM students")
      .first<{ count: number }>();
    const created = await apiRequest("/api/v1/admissions", admin, {
      method: "POST",
      body: admissionBody(),
    });
    expect(created.status).toBe(201);
    const record = await responseData(created);
    const id = String(record.id);
    expect(record.code).toMatch(/^ADM-\d{4,}$/);
    expect(record.status).toBe("New");

    const reviewing = await apiRequest(`/api/v1/admissions/${id}`, admin, {
      method: "PUT",
      body: { status: "Reviewing" },
    });
    expect(reviewing.status).toBe(200);
    const rejected = await apiRequest(`/api/v1/admissions/${id}`, admin, {
      method: "PUT",
      body: { status: "Not Approved" },
    });
    expect(rejected.status).toBe(200);
    const restored = await apiRequest(`/api/v1/admissions/${id}`, admin, {
      method: "PUT",
      body: { status: "Reviewing" },
    });
    expect(restored.status).toBe(200);

    const forbiddenTransition = await apiRequest(`/api/v1/admissions/${id}`, admin, {
      method: "PUT",
      body: { status: "New" },
    });
    expect(forbiddenTransition.status).toBe(409);
    const cannotApproveWithPut = await apiRequest(`/api/v1/admissions/${id}`, admin, {
      method: "PUT",
      body: { status: "Approved" },
    });
    expect(cannotApproveWithPut.status).toBe(400);

    const afterStudents = await database.prepare("SELECT COUNT(*) AS count FROM students")
      .first<{ count: number }>();
    expect(afterStudents?.count).toBe(beforeStudents?.count);
    const audit = await database.prepare(
      "SELECT action FROM audit_log WHERE entity_id = ? ORDER BY at",
    ).bind(id).all<{ action: string }>();
    expect(audit.results?.map((row) => row.action)).toEqual([
      "admission_created",
      "admission_updated",
      "admission_rejected",
      "admission_updated",
    ]);
  });

  it("rejects possible duplicates and force approval creates a separate student", async () => {
    const fixtures = getFixtures();
    const admission = await apiRequest("/api/v1/admissions", actorFor("admin"), {
      method: "POST",
      body: admissionBody({
        name: "  STUDENT   USER ",
        phone: "(000) 000-0000",
      }),
    });
    const admissionId = String((await responseData(admission)).id);
    const conflict = await apiRequest(`/api/v1/admissions/${admissionId}/approve`, actorFor("admin"), {
      method: "POST",
    });
    expect(conflict.status).toBe(409);
    const conflictBody = await conflict.json() as {
      details: { possibleDuplicateStudentId: string };
    };
    expect(await database.prepare(
      "SELECT id FROM students WHERE name = 'student user' AND phone = '0000000000'",
    ).all<{ id: string }>()).toMatchObject({
      results: expect.arrayContaining([
        expect.objectContaining({ id: conflictBody.details.possibleDuplicateStudentId }),
      ]),
    });

    const forced = await apiRequest(`/api/v1/admissions/${admissionId}/approve?force=true`, actorFor("admin"), {
      method: "POST",
    });
    expect(forced.status).toBe(200);
    const result = await responseData(forced);
    expect(result.student).toMatchObject({
      name: "STUDENT   USER",
      phone: "(000) 000-0000",
    });
    expect((result.student as Record<string, unknown>).id).not.toBe(fixtures.target.studentId);
    expect(result.credentials).toMatchObject({
      loginId: expect.stringMatching(/^SCA\d{4,}$/),
      temporaryPassword: expect.any(String),
    });
  });

  it("creates a fee plan only for positive fees and makes approval idempotent", async () => {
    const admin = actorFor("admin");
    const withFee = await apiRequest("/api/v1/admissions", admin, {
      method: "POST",
      body: admissionBody({ name: "Fee plan applicant" }),
    });
    const withFeeId = String((await responseData(withFee)).id);
    const approved = await apiRequest(`/api/v1/admissions/${withFeeId}/approve`, admin, {
      method: "POST",
    });
    expect(approved.status).toBe(200);
    const data = await responseData(approved);
    const student = data.student as Record<string, unknown>;
    expect(data.credentials).toMatchObject({
      loginId: student.prn,
      temporaryPassword: expect.any(String),
    });
    const feePlan = await database.prepare(
      "SELECT total_paise AS totalPaise FROM fee_plans WHERE student_id = ?",
    ).bind(student.id).first<{ totalPaise: number }>();
    expect(feePlan?.totalPaise).toBe(125000);
    const approvalAudit = await database.prepare(
      "SELECT action, details FROM audit_log WHERE entity_id = ? AND action = 'admission_approved'",
    ).bind(withFeeId).first<{ action: string; details: string }>();
    expect(approvalAudit).toMatchObject({
      action: "admission_approved",
      details: "{}",
    });
    expect(approvalAudit?.details).not.toContain(
      (data.credentials as { temporaryPassword: string }).temporaryPassword,
    );

    const secondApproval = await apiRequest(`/api/v1/admissions/${withFeeId}/approve`, admin, {
      method: "POST",
    });
    expect(await responseData(secondApproval)).toMatchObject({
      student: { id: student.id },
      credentials: null,
    });
    const readOnly = await apiRequest(`/api/v1/admissions/${withFeeId}`, admin, {
      method: "PUT",
      body: { name: "Changed after approval" },
    });
    expect(readOnly.status).toBe(409);
    const deleteGuard = await apiRequest(`/api/v1/admissions/${withFeeId}`, admin, {
      method: "DELETE",
    });
    expect(deleteGuard.status).toBe(409);

    const withoutFee = await apiRequest("/api/v1/admissions", admin, {
      method: "POST",
      body: admissionBody({ name: "No fee applicant", courseFeePaise: null }),
    });
    const withoutFeeId = String((await responseData(withoutFee)).id);
    const noCourse = await apiRequest("/api/v1/admissions", admin, {
      method: "POST",
      body: admissionBody({ name: "No course applicant", courseId: null, batchId: null }),
    });
    const noCourseId = String((await responseData(noCourse)).id);
    expect((await apiRequest(`/api/v1/admissions/${noCourseId}/approve`, admin, {
      method: "POST",
    })).status).toBe(400);

    const noFeeApproval = await apiRequest(`/api/v1/admissions/${withoutFeeId}/approve`, admin, {
      method: "POST",
    });
    const noFeeStudent = (await responseData(noFeeApproval)).student as Record<string, unknown>;
    const absentPlan = await database.prepare(
      "SELECT student_id FROM fee_plans WHERE student_id = ?",
    ).bind(noFeeStudent.id).first();
    expect(absentPlan).toBeNull();
  });

  it("creates at most one student and PRN for concurrent approvals", async () => {
    const admin = actorFor("admin");
    const admission = await apiRequest("/api/v1/admissions", admin, {
      method: "POST",
      body: admissionBody({ name: "Concurrent approval applicant", phone: "9765432100" }),
    });
    const id = String((await responseData(admission)).id);
    const responses = await Promise.all([
      apiRequest(`/api/v1/admissions/${id}/approve`, admin, { method: "POST" }),
      apiRequest(`/api/v1/admissions/${id}/approve`, admin, { method: "POST" }),
    ]);
    expect(responses.map((response) => response.status)).toEqual([200, 200]);
    const results = await Promise.all(responses.map(responseData));
    expect(results.filter((result) => result.credentials !== null)).toHaveLength(1);
    expect(results.filter((result) => result.credentials === null)).toHaveLength(1);
    const matchingStudents = await database.prepare(
      "SELECT id, prn FROM students WHERE name = 'Concurrent approval applicant' AND phone = '9765432100'",
    ).all<{ id: string; prn: string }>();
    expect(matchingStudents.results).toHaveLength(1);
    const linkedUsers = await database.prepare(
      "SELECT id FROM users WHERE student_id = ?",
    ).bind(matchingStudents.results![0]!.id).all();
    expect(linkedUsers.results).toHaveLength(1);
    expect(matchingStudents.results![0]!.prn).toMatch(/^SCA\d{4,}$/);
  });

  it("searches admissions and paginates with a sort allowlist", async () => {
    const admin = actorFor("admin");
    const unique = `Searchable-${crypto.randomUUID()}`;
    for (const name of [`${unique} A`, `${unique} B`]) {
      expect((await apiRequest("/api/v1/admissions", admin, {
        method: "POST",
        body: admissionBody({ name }),
      })).status).toBe(201);
    }
    const first = await apiRequest(
      `/api/v1/admissions?page=1&pageSize=1&search=${encodeURIComponent(unique)}&sort=name:asc`,
      admin,
    );
    expect(first.status).toBe(200);
    expect(await first.json()).toMatchObject({
      data: [{ name: `${unique} A` }],
      meta: { total: 2, page: 1, pageSize: 1 },
    });
    const filtered = await apiRequest(
      `/api/v1/admissions?search=${encodeURIComponent(unique)}&status=New`,
      admin,
    );
    expect(await filtered.json()).toMatchObject({
      data: expect.arrayContaining([
        expect.objectContaining({ name: `${unique} A`, status: "New" }),
        expect.objectContaining({ name: `${unique} B`, status: "New" }),
      ]),
      meta: { total: 2 },
    });
    const invalidSort = await apiRequest("/api/v1/admissions?sort=phone:asc", admin);
    expect(invalidSort.status).toBe(400);
    await invalidSort.json();
  });
});
