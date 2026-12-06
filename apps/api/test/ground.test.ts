import { SELF } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { istDateKey } from "../../../shared/dates.js";
import { prefixedUlid } from "../../../shared/ids.js";
import { database, getFixtures, testOrigin } from "./helpers/fixtures.js";
import { expectRoleMatrix, type MatrixActor } from "./helpers/role-matrix.js";

function actor(role: "admin" | "teacher" | "student"): MatrixActor {
  const found = getFixtures().actors.find((item) => item.role === role);
  if (!found) throw new Error(`Missing ${role} fixture`);
  return found;
}

function request(
  path: string,
  who: MatrixActor = { role: "unauthenticated" },
  options: { method?: string; body?: unknown } = {},
): Promise<Response> {
  const headers = new Headers({ Origin: testOrigin });
  if (who.cookie) headers.set("Cookie", who.cookie);
  if (options.body !== undefined) headers.set("Content-Type", "application/json");
  return SELF.fetch(`${testOrigin}${path}`, {
    method: options.method ?? "GET",
    headers,
    ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
  });
}

async function data<T>(response: Response): Promise<T> {
  const body = await response.json() as { data: T };
  return body.data;
}

function today(): string {
  return istDateKey(new Date(), "Asia/Kolkata");
}

function dateOffset(date: string, days: number): string {
  const result = new Date(`${date}T00:00:00.000Z`);
  result.setUTCDate(result.getUTCDate() + days);
  return result.toISOString().slice(0, 10);
}

function logBody(studentId: string, date = today()) {
  return {
    studentId,
    date,
    runs: [{ id: "run-1", distanceMeters: 100, timeSeconds: 12.5 }],
    shotPut: [{ id: "throw-1", distanceMeters: 6.2 }],
    other: [{ id: "activity-1", name: "Drill", details: "12 reps" }],
    notes: "Practice",
  };
}

describe("B8 ground management APIs", () => {
  it("scopes log lists and details by role and uses the student's current batch for upserts", async () => {
    const fixtures = getFixtures();
    const admin = actor("admin");
    const currentDate = dateOffset(today(), -1);
    const created = await request("/api/v1/ground/logs", admin, {
      method: "PUT", body: logBody(fixtures.users.student.studentId!, currentDate),
    });
    expect(created.status).toBe(200);
    const first = await data<{ id: string; batchId: string; analysis: { label: string } }>(created);
    expect(first).toMatchObject({ batchId: fixtures.batchId, analysis: { label: "On track" } });

    const otherBatchId = prefixedUlid("bat");
    const otherStudentId = prefixedUlid("stu");
    const now = new Date().toISOString();
    await database.batch([
      database.prepare(
        `INSERT INTO batches
         (id, name, course_id, trainer_id, schedule_text, created_at, updated_at)
         VALUES (?, 'Ground other batch', ?, NULL, 'other schedule', ?, ?)`,
      ).bind(otherBatchId, fixtures.courseId, now, now),
      database.prepare(
        `INSERT INTO students
         (id, prn, name, phone, course_id, batch_id, joined_on, created_at, updated_at)
         VALUES (?, ?, 'Ground other student', '2222222222', ?, ?, ?, ?, ?)`,
      ).bind(otherStudentId, `GND${crypto.randomUUID()}`, fixtures.courseId, otherBatchId, today(), now, now),
    ]);
    expect((await request("/api/v1/ground/logs", admin, {
      method: "PUT", body: logBody(otherStudentId, currentDate),
    })).status).toBe(200);

    const adminList = await data<Array<{ id: string }>>(await request("/api/v1/ground/logs", admin));
    const teacherList = await data<Array<{ id: string }>>(await request("/api/v1/ground/logs", actor("teacher")));
    const studentList = await data<Array<{ id: string; studentId: string }>>(
      await request("/api/v1/ground/logs", actor("student")),
    );
    expect(adminList).toHaveLength(2);
    expect(teacherList.map((row) => row.id)).toEqual([first.id]);
    expect(studentList).toMatchObject([{ id: first.id, studentId: fixtures.users.student.studentId }]);
    await expectRoleMatrix(getFixtures().actors, {
      unauthenticated: 401, admin: 200, teacher: 200, student: 200,
    }, (who) => request(`/api/v1/ground/logs/${first.id}`, who));
    const outOfScope = adminList.find((row) => row.id !== first.id)!;
    expect((await request(`/api/v1/ground/logs/${outOfScope.id}`, actor("teacher"))).status).toBe(404);
    expect((await request(`/api/v1/ground/logs/${outOfScope.id}`, actor("student"))).status).toBe(404);
  });

  it("rejects future dates, enforces teacher windows and student read-only access, and upserts uniquely", async () => {
    const fixtures = getFixtures();
    const studentId = fixtures.users.student.studentId!;
    expect((await request("/api/v1/ground/logs", actor("admin"), {
      method: "PUT", body: logBody(studentId, dateOffset(today(), 1)),
    })).status).toBe(400);
    expect((await request("/api/v1/ground/logs", actor("teacher"), {
      method: "PUT", body: logBody(studentId, dateOffset(today(), -8)),
    })).status).toBe(403);
    expect((await request("/api/v1/ground/logs", actor("teacher"), {
      method: "PUT", body: logBody(studentId, dateOffset(today(), -7)),
    })).status).toBe(200);
    expect((await request("/api/v1/ground/logs", actor("student"), {
      method: "PUT", body: logBody(studentId),
    })).status).toBe(403);

    const upsertDate = dateOffset(today(), -30);
    const first = await data<{ id: string }>(await request("/api/v1/ground/logs", actor("admin"), {
      method: "PUT", body: logBody(studentId, upsertDate),
    }));
    const updatedBody = { ...logBody(studentId, upsertDate), notes: "Updated" };
    const second = await data<{ id: string }>(await request("/api/v1/ground/logs", actor("admin"), {
      method: "PUT", body: updatedBody,
    }));
    expect(second.id).toBe(first.id);
    const rows = await database.prepare(
      "SELECT COUNT(*) AS total FROM ground_logs WHERE student_id = ? AND date = ?",
    ).bind(studentId, upsertDate).first<{ total: number }>();
    expect(rows?.total).toBe(1);
    const updated = await data<{ notes: string }>(
      await request(`/api/v1/ground/logs/${first.id}`, actor("admin")),
    );
    expect(updated.notes).toBe("Updated");
  });

  it("enforces entry, field, target, and note validation limits", async () => {
    const studentId = getFixtures().users.student.studentId!;
    const base = logBody(studentId);
    const invalidBodies = [
      { ...base, runs: Array.from({ length: 21 }, (_, index) => ({ id: `r${index}`, distanceMeters: 100, timeSeconds: 10 })) },
      { ...base, shotPut: Array.from({ length: 21 }, (_, index) => ({ id: `s${index}`, distanceMeters: 5 })) },
      { ...base, other: Array.from({ length: 11 }, (_, index) => ({ id: `o${index}`, name: "Activity", details: "" })) },
      { ...base, runs: [{ id: "r", distanceMeters: 0, timeSeconds: 10 }] },
      { ...base, runs: [{ id: "r", distanceMeters: 1.5, timeSeconds: 10 }] },
      { ...base, runs: [{ id: "r", distanceMeters: 10_001, timeSeconds: 10 }] },
      { ...base, runs: [{ id: "r", distanceMeters: 100, timeSeconds: 0 }] },
      { ...base, runs: [{ id: "r", distanceMeters: 100, timeSeconds: 36_001 }] },
      { ...base, shotPut: [{ id: "s", distanceMeters: 0 }] },
      { ...base, shotPut: [{ id: "s", distanceMeters: 101 }] },
      { ...base, other: [{ id: "o", name: " ", details: "" }] },
      { ...base, other: [{ id: "o", name: "x".repeat(81), details: "" }] },
      { ...base, other: [{ id: "o", name: "Activity", details: "x".repeat(501) }] },
      { ...base, notes: "x".repeat(1001) },
    ];
    for (const body of invalidBodies) {
      expect((await request("/api/v1/ground/logs", actor("admin"), {
        method: "PUT", body,
      })).status).toBe(400);
    }

    const fixture = getFixtures();
    const otherBatch = prefixedUlid("bat");
    const otherStudent = prefixedUlid("stu");
    const now = new Date().toISOString();
    await database.batch([
      database.prepare(
        `INSERT INTO batches
         (id, name, course_id, trainer_id, schedule_text, created_at, updated_at)
         VALUES (?, 'Unassigned batch', ?, NULL, 'schedule', ?, ?)`,
      ).bind(otherBatch, fixture.courseId, now, now),
      database.prepare(
        `INSERT INTO students
         (id, prn, name, phone, course_id, batch_id, joined_on, created_at, updated_at)
         VALUES (?, ?, 'Unassigned student', '3333333333', ?, ?, ?, ?, ?)`,
      ).bind(otherStudent, `UNA${crypto.randomUUID()}`, fixture.courseId, otherBatch, today(), now, now),
    ]);
    expect((await request("/api/v1/ground/logs", actor("teacher"), {
      method: "PUT", body: logBody(otherStudent),
    })).status).toBe(404);
  });

  it("compares the active roster, serves targets to signed-in users, and audits target updates", async () => {
    const fixtures = getFixtures();
    const batchId = fixtures.batchId;
    const date = dateOffset(today(), -2);
    const save = await request("/api/v1/ground/logs", actor("admin"), {
      method: "PUT",
      body: logBody(fixtures.users.student.studentId!, date),
    });
    expect(save.status).toBe(200);
    const [adminCompare, teacherCompare] = await Promise.all([
      request(`/api/v1/ground/logs/compare?batchId=${batchId}&date=${date}`, actor("admin")),
      request(`/api/v1/ground/logs/compare?batchId=${batchId}&date=${date}`, actor("teacher")),
    ]);
    expect(adminCompare.status).toBe(200);
    expect(teacherCompare.status).toBe(200);
    expect((await request(`/api/v1/ground/logs/compare?batchId=${batchId}&date=${date}`, actor("student"))).status).toBe(404);
    const roster = await data<Array<{
      studentId: string; analysis: string | { label: string }; log: { id: string } | null;
    }>>(adminCompare);
    expect(roster).toHaveLength(2);
    expect(roster.find((row) => row.studentId === fixtures.users.student.studentId)).toMatchObject({
      log: { id: expect.any(String) }, analysis: { label: "On track" },
    });
    expect(roster.some((row) => row.analysis === "No submission" && row.log === null)).toBe(true);

    await expectRoleMatrix(getFixtures().actors, {
      unauthenticated: 401, admin: 200, teacher: 200, student: 200,
    }, (who) => request("/api/v1/ground/targets", who));
    const targets = { run100mMaxSeconds: 13, run1600mMaxSeconds: 300, shotPutMinMeters: 5 };
    expect((await request("/api/v1/ground/targets", actor("admin"), {
      method: "PUT", body: targets,
    })).status).toBe(200);
    expect((await request("/api/v1/ground/targets", actor("teacher"), {
      method: "PUT", body: { ...targets, run100mMaxSeconds: 14 },
    })).status).toBe(200);
    expect((await request("/api/v1/ground/targets", actor("student"), {
      method: "PUT", body: targets,
    })).status).toBe(403);
    expect((await request("/api/v1/ground/targets", actor("admin"), {
      method: "PUT", body: { ...targets, shotPutMinMeters: 0 },
    })).status).toBe(400);
    const audit = await database.prepare(
      "SELECT action, details FROM audit_log WHERE action IN ('ground_log_saved', 'ground_targets_updated') ORDER BY at",
    ).all<{ action: string; details: string }>();
    expect(audit.results?.map((row) => row.action)).toContain("ground_targets_updated");
    const saveAudit = audit.results?.find((row) => row.action === "ground_log_saved");
    expect(JSON.parse(saveAudit?.details ?? "{}")).toEqual({ batchId, date });
  });

  it("allows only admins to delete logs and records a non-personal audit event", async () => {
    const fixtures = getFixtures();
    const date = dateOffset(today(), -3);
    const saved = await request("/api/v1/ground/logs", actor("admin"), {
      method: "PUT",
      body: logBody(fixtures.users.student.studentId!, date),
    });
    const log = await data<{ id: string }>(saved);
    expect(saved.status).toBe(200);
    expect((await request(`/api/v1/ground/logs/${log.id}`, actor("teacher"), {
      method: "DELETE",
    })).status).toBe(403);
    expect((await request(`/api/v1/ground/logs/${log.id}`, actor("student"), {
      method: "DELETE",
    })).status).toBe(403);
    expect((await request(`/api/v1/ground/logs/${log.id}`, actor("admin"), {
      method: "DELETE",
    })).status).toBe(204);
    expect((await request(`/api/v1/ground/logs/${log.id}`, actor("admin"))).status).toBe(404);
    const audit = await database.prepare(
      "SELECT action, details FROM audit_log WHERE entity_id = ? ORDER BY at",
    ).bind(log.id).all<{ action: string; details: string }>();
    const deletedAudit = audit.results?.find((row) => row.action === "ground_log_deleted");
    expect(deletedAudit).toBeDefined();
    expect(JSON.parse(deletedAudit?.details ?? "{}")).toEqual({ batchId: fixtures.batchId, date });
  });
});
