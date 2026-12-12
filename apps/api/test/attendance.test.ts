import { SELF } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { istDateKey } from "../../../shared/dates.js";
import { prefixedUlid } from "../../../shared/ids.js";
import { hashPassword } from "../../../shared/password.js";
import { createSession } from "../src/auth.js";
import {
  database,
  getFixtures,
  testOrigin,
  testPassword,
  testPepper,
} from "./helpers/fixtures.js";
import { expectRoleMatrix, type MatrixActor, type RoleMatrixStatuses } from "./helpers/role-matrix.js";

const readStatuses: RoleMatrixStatuses = {
  unauthenticated: 401,
  admin: 200,
  teacher: 200,
  student: 200,
};
const managerStatuses: RoleMatrixStatuses = {
  unauthenticated: 401,
  admin: 200,
  teacher: 200,
  student: 403,
};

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

async function responseData<T = Record<string, unknown>>(response: Response): Promise<T> {
  const body = await response.json() as { data: T };
  return body.data;
}

function dateOffset(date: string, days: number): string {
  const value = new Date(`${date}T00:00:00.000Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

function today(): string {
  return istDateKey(new Date(), "Asia/Kolkata");
}

function save(
  actor: MatrixActor,
  batchId: string,
  date: string,
  records: Array<{ studentId: string; status: string }>,
): Promise<Response> {
  return apiRequest("/api/v1/attendance/batch-save", actor, {
    method: "POST",
    body: { batchId, date, records },
  });
}

async function createOtherTeacher(): Promise<MatrixActor> {
  const { courseId } = getFixtures();
  const trainerId = prefixedUlid("trn");
  const batchId = prefixedUlid("bat");
  const userId = prefixedUlid("usr");
  const now = new Date().toISOString();
  const loginId = `other-${crypto.randomUUID()}@example.test`;
  const passwordHash = await hashPassword(testPassword, testPepper);
  await database.batch([
    database.prepare(
      `INSERT INTO trainers
       (id, name, specialization, role_title, status, color, created_at, updated_at)
       VALUES (?, 'Other teacher', 'fixture', 'fixture', 'On duty', '#654321', ?, ?)`,
    ).bind(trainerId, now, now),
    database.prepare(
      `INSERT INTO batches
       (id, name, course_id, trainer_id, schedule_text, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'other schedule', ?, ?)`,
    ).bind(batchId, `Other batch ${crypto.randomUUID()}`, courseId, trainerId, now, now),
    database.prepare(
      `INSERT INTO users
       (id, role, login_id, name, password_hash, must_change_password, status,
        student_id, trainer_id, failed_attempts, locked_until, created_at, updated_at)
       VALUES (?, 'teacher', ?, 'Other teacher', ?, 0, 'active', NULL, ?, 0, NULL, ?, ?)`,
    ).bind(userId, loginId, passwordHash, trainerId, now, now),
  ]);
  const { token } = await createSession(database, userId);
  return { role: "teacher", userId, loginId, cookie: `__Host-vasid=${token}` };
}

describe("B4 attendance APIs", () => {
  it("enforces role matrices for list, roster, summary, batch-save, update, and delete", async () => {
    const fixtures = getFixtures();
    const admin = actorFor("admin");
    const date = today();
    const saved = await save(admin, fixtures.batchId, date, [
      { studentId: fixtures.users.student.studentId!, status: "Present" },
    ]);
    expect(saved.status).toBe(200);
    const savedRecords = await apiRequest(
      `/api/v1/attendance?date=${date}`,
      admin,
    ).then((response) => response.json()) as { data: Array<{ id: string }> };
    const id = savedRecords.data[0]!.id;

    await expectRoleMatrix(getFixtures().actors, readStatuses, (actor) =>
      apiRequest("/api/v1/attendance", actor));
    await expectRoleMatrix(getFixtures().actors, managerStatuses, (actor) =>
      apiRequest(`/api/v1/attendance/roster?batchId=${fixtures.batchId}&date=${date}`, actor));
    await expectRoleMatrix(getFixtures().actors, readStatuses, (actor) =>
      apiRequest("/api/v1/attendance/summary", actor));
    await expectRoleMatrix(getFixtures().actors, managerStatuses, (actor) =>
      save(actor, fixtures.batchId, date, [
        { studentId: fixtures.users.student.studentId!, status: "Present" },
      ]));
    await expectRoleMatrix(getFixtures().actors, {
      unauthenticated: 401, admin: 200, teacher: 200, student: 403,
    }, (actor) => apiRequest(`/api/v1/attendance/${id}`, actor, {
      method: "PUT",
      ...(actor.role === "admin" || actor.role === "teacher" ? { body: { status: "Late" } } : {}),
    }));
    await expectRoleMatrix(getFixtures().actors, {
      unauthenticated: 401, admin: 204, teacher: 403, student: 403,
    }, (actor) => apiRequest(`/api/v1/attendance/${id}`, actor, { method: "DELETE" }));
  });

  it("rejects future dates and enforces the teacher seven-day window", async () => {
    const fixtures = getFixtures();
    const admin = actorFor("admin");
    const teacher = actorFor("teacher");
    const studentId = fixtures.users.student.studentId!;
    const future = await save(admin, fixtures.batchId, dateOffset(today(), 1), [
      { studentId, status: "Present" },
    ]);
    expect(future.status).toBe(400);

    const outsideWindow = await save(teacher, fixtures.batchId, dateOffset(today(), -8), [
      { studentId, status: "Present" },
    ]);
    expect(outsideWindow.status).toBe(403);
    expect((await save(teacher, fixtures.batchId, dateOffset(today(), -7), [
      { studentId, status: "Present" },
    ])).status).toBe(200);

    const olderAdminRecord = await save(admin, fixtures.batchId, dateOffset(today(), -30), [
      { studentId, status: "Absent" },
    ]);
    expect(olderAdminRecord.status).toBe(200);

    const oldDate = dateOffset(today(), -8);
    await save(admin, fixtures.batchId, oldDate, [{ studentId, status: "Absent" }]);
    const oldRecordResponse = await apiRequest(
      `/api/v1/attendance?date=${oldDate}&studentId=${studentId}`,
      admin,
    );
    const oldRecords = await oldRecordResponse.json() as { data: Array<{ id: string }> };
    const oldRecordId = oldRecords.data[0]!.id;
    expect((await apiRequest(`/api/v1/attendance/${oldRecordId}`, teacher, {
      method: "PUT",
      body: { status: "Late" },
    })).status).toBe(403);
    expect((await apiRequest(`/api/v1/attendance/${oldRecordId}`, admin, {
      method: "PUT",
      body: { status: "Late" },
    })).status).toBe(200);
  });

  it("rejects students who are inactive or not members of the selected batch", async () => {
    const fixtures = getFixtures();
    const otherBatchId = prefixedUlid("bat");
    const otherStudentId = prefixedUlid("stu");
    const now = new Date().toISOString();
    await database.batch([
      database.prepare(
        `INSERT INTO batches
         (id, name, course_id, trainer_id, schedule_text, created_at, updated_at)
         VALUES (?, ?, ?, NULL, 'other schedule', ?, ?)`,
      ).bind(otherBatchId, `Other batch ${crypto.randomUUID()}`, fixtures.courseId, now, now),
      database.prepare(
        `INSERT INTO students
         (id, prn, name, phone, course_id, batch_id, joined_on, created_at, updated_at)
         VALUES (?, ?, 'Out of batch student', '1111111111', ?, ?, ?, ?, ?)`,
      ).bind(otherStudentId, `OTHER${crypto.randomUUID()}`, fixtures.courseId, otherBatchId, today(), now, now),
    ]);
    const response = await save(actorFor("admin"), fixtures.batchId, today(), [
      { studentId: otherStudentId, status: "Present" },
    ]);
    expect(response.status).toBe(400);

    await database.prepare("UPDATE students SET status = 'Inactive' WHERE id = ?")
      .bind(fixtures.users.student.studentId).run();
    const inactive = await save(actorFor("admin"), fixtures.batchId, today(), [
      { studentId: fixtures.users.student.studentId!, status: "Present" },
    ]);
    expect(inactive.status).toBe(400);
  });

  it("upserts idempotently without duplicates and audits existing status changes", async () => {
    const fixtures = getFixtures();
    const admin = actorFor("admin");
    const studentId = fixtures.users.student.studentId!;
    const date = today();

    expect((await save(admin, fixtures.batchId, date, [{ studentId, status: "Present" }])).status)
      .toBe(200);
    expect((await save(admin, fixtures.batchId, date, [{ studentId, status: "Absent" }])).status)
      .toBe(200);
    expect((await save(admin, fixtures.batchId, date, [{ studentId, status: "Absent" }])).status)
      .toBe(200);
    const row = await database.prepare(
      "SELECT COUNT(*) AS count, MAX(status) AS status FROM attendance WHERE student_id = ? AND date = ?",
    ).bind(studentId, date).first<{ count: number; status: string }>();
    expect(row).toEqual({ count: 1, status: "Absent" });
    const roster = await apiRequest(
      `/api/v1/attendance/roster?batchId=${fixtures.batchId}&date=${date}`,
      admin,
    );
    const rosterBody = await responseData<Array<{ studentId: string; attendanceStatus: string }>>(roster);
    expect(rosterBody.find((record) => record.studentId === studentId)?.attendanceStatus).toBe("Absent");

    const audits = await database.prepare(
      `SELECT details FROM audit_log
       WHERE action = 'attendance_saved' AND entity_id = ? ORDER BY rowid`,
    ).bind(fixtures.batchId).all<{ details: string }>();
    const details = audits.results.map((entry) => JSON.parse(entry.details) as {
      count: number;
      existingRowsChanged: boolean;
    });
    expect(details.slice(-3)).toEqual([
      { batchId: fixtures.batchId, date, count: 1, existingRowsChanged: false },
      { batchId: fixtures.batchId, date, count: 1, existingRowsChanged: true },
      { batchId: fixtures.batchId, date, count: 1, existingRowsChanged: true },
    ]);
    expect(Object.keys(details[0]!).sort()).toEqual([
      "batchId", "count", "date", "existingRowsChanged",
    ]);

    const concurrentDate = dateOffset(date, -2);
    const concurrent = await Promise.all([
      save(admin, fixtures.batchId, concurrentDate, [{ studentId, status: "Present" }]),
      save(admin, fixtures.batchId, concurrentDate, [{ studentId, status: "Late" }]),
    ]);
    expect(concurrent.map((response) => response.status)).toEqual([200, 200]);
    const concurrentCount = await database.prepare(
      "SELECT COUNT(*) AS count FROM attendance WHERE student_id = ? AND date = ?",
    ).bind(studentId, concurrentDate).first<{ count: number }>();
    expect(concurrentCount?.count).toBe(1);
  });

  it("counts Late as attended and returns null percentage for an empty range", async () => {
    const fixtures = getFixtures();
    const admin = actorFor("admin");
    const currentDate = today();
    const previousDate = dateOffset(currentDate, -1);
    const firstStudentId = fixtures.users.student.studentId!;
    const secondStudentId = fixtures.target.studentId!;
    await save(admin, fixtures.batchId, currentDate, [
      { studentId: firstStudentId, status: "Present" },
      { studentId: secondStudentId, status: "Late" },
    ]);
    await save(admin, fixtures.batchId, previousDate, [
      { studentId: firstStudentId, status: "Absent" },
      { studentId: secondStudentId, status: "Leave" },
    ]);

    const response = await apiRequest(
      `/api/v1/attendance/summary?batchId=${fixtures.batchId}&from=${previousDate}&to=${currentDate}`,
      admin,
    );
    expect(await responseData(response)).toEqual({
      present: 1, late: 1, absent: 1, leave: 1, total: 4, percentage: 50,
    });
    const empty = await apiRequest(
      "/api/v1/attendance/summary?from=1900-01-01&to=1900-01-02",
      admin,
    );
    expect(await responseData(empty)).toEqual({
      present: 0, late: 0, absent: 0, leave: 0, total: 0, percentage: null,
    });
    const grouped = await apiRequest(
      `/api/v1/attendance/summary?batchId=${fixtures.batchId}&from=${previousDate}&to=${currentDate}&groupBy=student`,
      admin,
    );
    const groups = await responseData<Array<{ studentId: string; total: number }>>(grouped);
    expect(groups).toHaveLength(2);
    expect(groups.every((group) => group.total === 2)).toBe(true);
  });

  it("supports filters and pagination while students see only their own rows", async () => {
    const fixtures = getFixtures();
    const admin = actorFor("admin");
    const currentDate = today();
    const previousDate = dateOffset(currentDate, -1);
    await save(admin, fixtures.batchId, currentDate, [
      { studentId: fixtures.users.student.studentId!, status: "Present" },
      { studentId: fixtures.target.studentId!, status: "Late" },
    ]);
    await save(admin, fixtures.batchId, previousDate, [
      { studentId: fixtures.users.student.studentId!, status: "Absent" },
      { studentId: fixtures.target.studentId!, status: "Leave" },
    ]);

    const filtered = await apiRequest(
      `/api/v1/attendance?batchId=${fixtures.batchId}&date=${currentDate}&status=Late&page=1&pageSize=1`,
      admin,
    );
    const filteredBody = await filtered.json() as {
      data: Array<{ studentId: string }>;
      meta: { total: number; page: number; pageSize: number };
    };
    expect(filteredBody.data.map((record) => record.studentId)).toEqual([fixtures.target.studentId]);
    expect(filteredBody.meta).toEqual({ total: 1, page: 1, pageSize: 1 });

    const page = await apiRequest(
      `/api/v1/attendance?batchId=${fixtures.batchId}&from=${previousDate}&to=${currentDate}&page=2&pageSize=2`,
      admin,
    );
    const pageBody = await page.json() as { data: unknown[]; meta: { total: number } };
    expect(pageBody.data).toHaveLength(2);
    expect(pageBody.meta.total).toBe(4);

    const ownRows = await apiRequest("/api/v1/attendance", actorFor("student"));
    const ownBody = await ownRows.json() as { data: Array<{ studentId: string }> };
    expect(ownBody.data.every((record) => record.studentId === fixtures.users.student.studentId))
      .toBe(true);
  });

  it("returns 404 for another teacher or student outside attendance scope", async () => {
    const fixtures = getFixtures();
    const admin = actorFor("admin");
    const saveResponse = await save(admin, fixtures.batchId, today(), [
      { studentId: fixtures.users.student.studentId!, status: "Present" },
    ]);
    const saved = await apiRequest(`/api/v1/attendance?date=${today()}`, admin)
      .then((response) => response.json()) as { data: Array<{ id: string }> };
    const recordId = saved.data[0]!.id;
    const otherTeacher = await createOtherTeacher();
    const otherTeacherRoster = await apiRequest(
      `/api/v1/attendance/roster?batchId=${fixtures.batchId}&date=${today()}`,
      otherTeacher,
    );
    expect(otherTeacherRoster.status).toBe(404);
    expect((await apiRequest(`/api/v1/attendance/${recordId}`, otherTeacher)).status).toBe(404);
    expect((await apiRequest(
      `/api/v1/attendance/summary?batchId=${fixtures.batchId}`,
      otherTeacher,
    )).status).toBe(404);
    expect((await apiRequest(
      `/api/v1/attendance/${recordId}`,
      actorFor("student"),
    )).status).toBe(200);
    const wrongStudent = await apiRequest(
      `/api/v1/attendance/summary?studentId=${fixtures.target.studentId}`,
      actorFor("student"),
    );
    expect(wrongStudent.status).toBe(404);
  });

  it("retains historic attendance when a student is moved to another batch", async () => {
    const fixtures = getFixtures();
    const admin = actorFor("admin");
    const studentId = fixtures.users.student.studentId!;
    const date = dateOffset(today(), -1);
    await save(admin, fixtures.batchId, date, [
      { studentId, status: "Present" },
      { studentId: fixtures.target.studentId!, status: "Late" },
    ]);
    const newBatchId = prefixedUlid("bat");
    const now = new Date().toISOString();
    await database.prepare(
      `INSERT INTO batches
       (id, name, course_id, trainer_id, schedule_text, created_at, updated_at)
       VALUES (?, ?, ?, NULL, 'new schedule', ?, ?)`,
    ).bind(newBatchId, `Moved batch ${crypto.randomUUID()}`, fixtures.courseId, now, now).run();
    await database.prepare("UPDATE students SET batch_id = ? WHERE id = ?")
      .bind(newBatchId, studentId).run();
    const history = await database.prepare(
      "SELECT batch_id AS batchId FROM attendance WHERE student_id = ? AND date = ?",
    ).bind(studentId, date).first<{ batchId: string }>();
    expect(history?.batchId).toBe(fixtures.batchId);
    const archived = await apiRequest(`/api/v1/students/${fixtures.target.studentId}`, admin, {
      method: "DELETE",
    });
    expect(archived.status).toBe(204);
    const retained = await database.prepare(
      "SELECT COUNT(*) AS count FROM attendance WHERE date = ?",
    ).bind(date).first<{ count: number }>();
    expect(retained?.count).toBe(2);
  });

  it("tracks academy and ground attendance separately across all active students", async () => {
    const fixtures = getFixtures();
    const admin = actorFor("admin");
    const studentId = fixtures.users.student.studentId!;
    const secondStudentId = fixtures.target.studentId!;
    const date = today();
    const otherBatchId = prefixedUlid("bat");
    const now = new Date().toISOString();
    await database.batch([
      database.prepare(
        `INSERT INTO batches
         (id, name, course_id, trainer_id, schedule_text, created_at, updated_at)
         VALUES (?, ?, ?, NULL, 'evening schedule', ?, ?)`,
      ).bind(otherBatchId, `Ground batch ${crypto.randomUUID()}`, fixtures.courseId, now, now),
      database.prepare("UPDATE students SET batch_id = ? WHERE id = ?")
        .bind(otherBatchId, secondStudentId),
    ]);

    const academySave = await save(admin, fixtures.batchId, date, [
      { studentId, status: "Present" },
    ]);
    expect(academySave.status).toBe(200);

    const groundRosterResponse = await apiRequest(
      `/api/v1/attendance/roster?sessionType=ground&date=${date}`,
      admin,
    );
    expect(groundRosterResponse.status).toBe(200);
    const groundRoster = await responseData<Array<{ studentId: string; attendanceStatus: string | null }>>(
      groundRosterResponse,
    );
    expect(groundRoster.map((row) => row.studentId)).toEqual(
      expect.arrayContaining([studentId, secondStudentId]),
    );
    expect(groundRoster.find((row) => row.studentId === studentId)?.attendanceStatus).toBeNull();

    const groundSave = await apiRequest("/api/v1/attendance/batch-save", admin, {
      method: "POST",
      body: {
        sessionType: "ground",
        batchId: null,
        date,
        records: [
          { studentId, status: "Absent" },
          { studentId: secondStudentId, status: "Leave" },
        ],
      },
    });
    expect(groundSave.status).toBe(200);

    const academySummary = await responseData(await apiRequest(
      `/api/v1/attendance/summary?sessionType=academy&studentId=${studentId}&from=${date}&to=${date}`,
      admin,
    ));
    const groundSummary = await responseData(await apiRequest(
      `/api/v1/attendance/summary?sessionType=ground&studentId=${studentId}&from=${date}&to=${date}`,
      admin,
    ));
    expect(academySummary).toMatchObject({ present: 1, absent: 0, leave: 0, total: 1 });
    expect(groundSummary).toMatchObject({ present: 0, absent: 1, leave: 0, total: 1 });
  });
});
