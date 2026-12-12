import { SELF } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { prefixedUlid } from "../../../shared/ids.js";
import { createSession } from "../src/auth.js";
import {
  database,
  getFixtures,
  testOrigin,
} from "./helpers/fixtures.js";
import {
  expectRoleMatrix,
  type MatrixActor,
  type RoleMatrixStatuses,
} from "./helpers/role-matrix.js";

const readStatuses: RoleMatrixStatuses = {
  unauthenticated: 401,
  admin: 200,
  teacher: 200,
  student: 200,
};
const adminOnlyStatuses: RoleMatrixStatuses = {
  unauthenticated: 401,
  admin: 200,
  teacher: 403,
  student: 403,
};

function actorFor(role: "admin" | "teacher" | "student"): MatrixActor {
  const { actors } = getFixtures();
  const actor = actors.find((item) => item.role === role);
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

function createBodies() {
  const fixture = getFixtures();
  const suffix = crypto.randomUUID();
  return {
    courses: { name: `Course ${suffix}`, defaultFeePaise: 120000 },
    trainers: {
      name: `Trainer ${suffix}`,
      specialization: "Mathematics",
      roleTitle: "Senior trainer",
      color: "#123456",
      loginId: `trainer-${suffix}@example.test`,
    },
    batches: {
      name: `Batch ${suffix}`,
      courseId: fixture.courseId,
      trainerId: fixture.trainerId,
      scheduleText: "Monday and Wednesday",
      startTime: "15:00",
      endTime: "16:00",
    },
    students: {
      name: `Student ${suffix}`,
      phone: "9876543210",
      courseId: fixture.courseId,
      batchId: fixture.batchId,
      joinedOn: "2026-01-15",
    },
    notices: {
      title: `Notice ${suffix}`,
      description: "An academy update",
      audienceType: "all",
      status: "Published",
      publishedOn: "2026-01-15",
    },
    facilities: {
      name: `Facility ${suffix}`,
      type: "Classroom",
      scheduleText: "Weekdays",
      capacity: "30",
    },
    timetable: {
      title: `Timetable ${suffix}`,
      activityType: "Class",
      batchId: fixture.batchId,
      trainerId: fixture.trainerId,
      dayOfWeek: "Tuesday",
      startTime: "15:00",
      endTime: "16:00",
      location: "Room 1",
    },
  };
}

describe("B2a master-data APIs", () => {
  it("applies the role matrix to all seven list endpoints", async () => {
    for (const resource of [
      "courses", "trainers", "batches", "students", "notices", "facilities", "timetable",
    ]) {
      await expectRoleMatrix(getFixtures().actors, readStatuses, (actor) =>
        apiRequest(`/api/v1/${resource}`, actor),
      );
    }
  });

  it("scopes details to the signed-in student and trainer", async () => {
    const fixtures = getFixtures();
    const student = actorFor("student");
    const teacher = actorFor("teacher");
    const bodies = createBodies();
    const notice = await apiRequest("/api/v1/notices", actorFor("admin"), {
      method: "POST",
      body: bodies.notices,
    });
    const facility = await apiRequest("/api/v1/facilities", actorFor("admin"), {
      method: "POST",
      body: bodies.facilities,
    });
    const timetable = await apiRequest("/api/v1/timetable", actorFor("admin"), {
      method: "POST",
      body: { ...bodies.timetable, startTime: "17:00", endTime: "18:00" },
    });
    const resourceIds: Record<string, string> = {
      courses: fixtures.courseId,
      trainers: fixtures.trainerId,
      batches: fixtures.batchId,
      students: fixtures.users.student.studentId!,
      notices: String((await responseData(notice)).id),
      facilities: String((await responseData(facility)).id),
      timetable: String((await responseData(timetable)).id),
    };
    for (const [resource, id] of Object.entries(resourceIds)) {
      await expectRoleMatrix(getFixtures().actors, readStatuses, (actor) =>
        apiRequest(`/api/v1/${resource}/${id}`, actor),
      );
    }

    expect((await apiRequest(`/api/v1/students/${fixtures.users.student.studentId}`, student)).status)
      .toBe(200);
    expect((await apiRequest(`/api/v1/students/${fixtures.target.studentId}`, student)).status)
      .toBe(404);
    expect((await apiRequest(`/api/v1/students/${fixtures.target.studentId}`, teacher)).status)
      .toBe(200);
    expect((await apiRequest(`/api/v1/batches/${fixtures.batchId}`, student)).status).toBe(200);
    expect((await apiRequest(`/api/v1/trainers/${fixtures.trainerId}`, student)).status).toBe(200);

    const studentTrainer = await responseData(
      await apiRequest(`/api/v1/trainers/${fixtures.trainerId}`, student),
    );
    expect(Object.keys(studentTrainer).sort()).toEqual(["name", "specialization"]);

    const now = new Date().toISOString();
    const otherCourseId = prefixedUlid("crs");
    const otherTrainerId = prefixedUlid("trn");
    const otherBatchId = prefixedUlid("bat");
    const otherStudentId = prefixedUlid("stu");
    const otherNoticeId = prefixedUlid("ntc");
    const otherTimetableId = prefixedUlid("tme");
    const adminId = getFixtures().users.admin.id;
    await database.batch([
      database.prepare(
        "INSERT INTO courses (id, name, created_at, updated_at) VALUES (?, ?, ?, ?)",
      ).bind(otherCourseId, `Other course ${crypto.randomUUID()}`, now, now),
      database.prepare(
        `INSERT INTO trainers
         (id, name, specialization, role_title, status, color, created_at, updated_at)
         VALUES (?, 'Other trainer', 'Physics', 'Trainer', 'On duty', '#654321', ?, ?)`,
      ).bind(otherTrainerId, now, now),
      database.prepare(
        `INSERT INTO batches
         (id, name, course_id, trainer_id, schedule_text, created_at, updated_at)
         VALUES (?, 'Other batch', ?, ?, 'Other schedule', ?, ?)`,
      ).bind(otherBatchId, otherCourseId, otherTrainerId, now, now),
      database.prepare(
        `INSERT INTO students
         (id, prn, name, phone, course_id, batch_id, joined_on, created_at, updated_at)
         VALUES (?, ?, 'Out of scope student', '0000000000', ?, ?, ?, ?, ?)`,
      ).bind(otherStudentId, `OTHER${crypto.randomUUID()}`, otherCourseId, otherBatchId, now.slice(0, 10), now, now),
      database.prepare(
        `INSERT INTO notices
         (id, title, description, audience_type, batch_id, status, created_by, created_at, updated_at)
         VALUES (?, 'Other notice', 'Other batch only', 'batch', ?, 'Published', ?, ?, ?)`,
      ).bind(otherNoticeId, otherBatchId, adminId, now, now),
      database.prepare(
        `INSERT INTO timetable_entries
         (id, title, activity_type, batch_id, trainer_id, day_of_week, start_time, end_time,
          location, status, created_at, updated_at)
         VALUES (?, 'Other class', 'Class', ?, ?, 'Wednesday', '10:00', '11:00',
          'Other room', 'Scheduled', ?, ?)`,
      ).bind(otherTimetableId, otherBatchId, otherTrainerId, now, now),
    ]);

    for (const [resource, id] of [
      ["trainers", otherTrainerId],
      ["batches", otherBatchId],
      ["students", otherStudentId],
      ["notices", otherNoticeId],
      ["timetable", otherTimetableId],
    ]) {
      expect((await apiRequest(`/api/v1/${resource}/${id}`, teacher)).status).toBe(404);
      expect((await apiRequest(`/api/v1/${resource}/${id}`, student)).status).toBe(404);
    }
  });

  it("uses strict payloads and allows teachers to create only assigned-batch notices", async () => {
    const fixtures = getFixtures();
    const bodies = createBodies();
    for (const resource of [
      "courses", "trainers", "batches", "students", "facilities", "timetable",
    ] as const) {
      await expectRoleMatrix(getFixtures().actors, {
        unauthenticated: 401,
        admin: 201,
        teacher: 403,
        student: 403,
      }, (actor) =>
        apiRequest(`/api/v1/${resource}`, actor, {
          method: "POST",
          ...(actor.role === "admin" ? { body: bodies[resource] } : {}),
        }),
      );
    }

    const teacherNotice = {
      ...bodies.notices,
      audienceType: "batch",
      batchId: fixtures.batchId,
    };
    const createdTeacherNotice = await apiRequest("/api/v1/notices", actorFor("teacher"), {
      method: "POST",
      body: teacherNotice,
    });
    expect(createdTeacherNotice.status).toBe(201);
    const teacherNoticeRecord = await responseData(createdTeacherNotice);
    expect((await apiRequest(
      `/api/v1/notices/${String(teacherNoticeRecord.id)}`,
      actorFor("teacher"),
    )).status).toBe(200);
    expect(teacherNoticeRecord).toMatchObject({
      audienceType: "batch",
      batchId: fixtures.batchId,
      status: "Published",
    });

    expect((await apiRequest("/api/v1/notices", actorFor("teacher"), {
      method: "POST",
      body: { ...bodies.notices, audienceType: "all" },
    })).status).toBe(403);
    expect((await apiRequest("/api/v1/notices", actorFor("teacher"), {
      method: "POST",
      body: { ...teacherNotice, status: "Draft" },
    })).status).toBe(403);
    expect((await apiRequest("/api/v1/notices", actorFor("student"), {
      method: "POST",
      body: teacherNotice,
    })).status).toBe(403);

    const otherTrainer = await apiRequest("/api/v1/trainers", actorFor("admin"), {
      method: "POST",
      body: createBodies().trainers,
    });
    const otherTrainerId = String((await responseData(otherTrainer)).id);
    const otherBatch = await apiRequest("/api/v1/batches", actorFor("admin"), {
      method: "POST",
      body: {
        ...bodies.batches,
        name: `Other trainer batch ${crypto.randomUUID()}`,
        trainerId: otherTrainerId,
      },
    });
    const otherBatchId = String((await responseData(otherBatch)).id);
    expect((await apiRequest("/api/v1/notices", actorFor("teacher"), {
      method: "POST",
      body: { ...teacherNotice, batchId: otherBatchId },
    })).status).toBe(403);

    const teacherNoticeId = String(teacherNoticeRecord.id);
    expect((await apiRequest(`/api/v1/notices/${teacherNoticeId}`, actorFor("teacher"), {
      method: "PUT",
      body: { description: "Teacher edit attempt" },
    })).status).toBe(403);
    expect((await apiRequest(`/api/v1/notices/${teacherNoticeId}`, actorFor("teacher"), {
      method: "DELETE",
    })).status).toBe(403);

    const batch = await apiRequest("/api/v1/batches", actorFor("admin"), {
      method: "POST",
      body: { ...bodies.batches, name: `Timed batch ${crypto.randomUUID()}` },
    });
    expect(batch.status).toBe(201);
    expect(await responseData(batch)).toMatchObject({ startTime: "15:00", endTime: "16:00" });

    const invalidBatchTime = await apiRequest("/api/v1/batches", actorFor("admin"), {
      method: "POST",
      body: {
        ...bodies.batches,
        name: `Invalid timed batch ${crypto.randomUUID()}`,
        startTime: "16:00",
        endTime: "15:00",
      },
    });
    expect(invalidBatchTime.status).toBe(400);

    const invalid = await apiRequest("/api/v1/courses", actorFor("admin"), {
      method: "POST",
      body: { name: "Unexpected", unknownField: true },
    });
    expect(invalid.status).toBe(400);

    const notice = await apiRequest("/api/v1/notices", actorFor("admin"), {
      method: "POST",
      body: bodies.notices,
    });
    const facility = await apiRequest("/api/v1/facilities", actorFor("admin"), {
      method: "POST",
      body: bodies.facilities,
    });
    const timetable = await apiRequest("/api/v1/timetable", actorFor("admin"), {
      method: "POST",
      body: { ...bodies.timetable, startTime: "17:00", endTime: "18:00" },
    });
    const ids: Record<string, string> = {
      courses: fixtures.courseId,
      trainers: fixtures.trainerId,
      batches: fixtures.batchId,
      students: fixtures.users.student.studentId!,
      notices: String((await responseData(notice)).id),
      facilities: String((await responseData(facility)).id),
      timetable: String((await responseData(timetable)).id),
    };
    const updates: Record<string, Record<string, unknown>> = {
      courses: { name: "Updated fixture course" },
      trainers: { specialization: "Updated specialization" },
      batches: { scheduleText: "Updated schedule" },
      students: { phone: "9876543211" },
      notices: { description: "Updated notice" },
      facilities: { capacity: "36" },
      timetable: { location: "Updated room" },
    };
    for (const [resource, id] of Object.entries(ids)) {
      await expectRoleMatrix(getFixtures().actors, adminOnlyStatuses, (actor) =>
        apiRequest(`/api/v1/${resource}/${id}`, actor, {
          method: "PUT",
          ...(actor.role === "admin" ? { body: updates[resource] } : {}),
        }),
      );
    }
  });

  it("allocates unique PRNs and creates student logins with a forced password change", async () => {
    const body = createBodies().students;
    const admin = actorFor("admin");
    const [first, second] = await Promise.all([
      apiRequest("/api/v1/students", admin, { method: "POST", body }),
      apiRequest("/api/v1/students", admin, { method: "POST", body: { ...body, name: "Concurrent student" } }),
    ]);
    expect(first.status).toBe(201);
    expect(second.status).toBe(201);
    const firstData = await responseData(first);
    const secondData = await responseData(second);
    const credentials = firstData.credentials as { loginId: string; temporaryPassword: string };
    const otherCredentials = secondData.credentials as { loginId: string; temporaryPassword: string };
    expect(credentials.loginId).toMatch(/^SCA\d{4,}$/);
    expect(otherCredentials.loginId).not.toBe(credentials.loginId);
    for (const studentData of [firstData, secondData]) {
      expect(studentData).not.toHaveProperty("password_hash");
      const studentId = String(studentData.id);
      const audit = await database.prepare(
        "SELECT details FROM audit_log WHERE entity_id = ? AND action = 'created' LIMIT 1",
      ).bind(studentId).first<{ details: string }>();
      expect(audit?.details).not.toContain(credentials.temporaryPassword);
      expect(audit?.details).not.toContain(otherCredentials.temporaryPassword);
    }

    const login = await apiRequest("/api/v1/auth/login", { role: "unauthenticated" }, {
      method: "POST",
      body: { identifier: credentials.loginId, password: credentials.temporaryPassword },
    });
    expect(login.status).toBe(200);
    const me = await apiRequest("/api/v1/auth/me", {
      role: "student",
      cookie: login.headers.get("set-cookie")?.split(";")[0],
    });
    expect(await me.json()).toMatchObject({
      data: { role: "student", mustChangePassword: true },
    });
  });

  it("assigns multiple batches to a trainer and synchronizes assignments on update", async () => {
    const admin = actorFor("admin");
    const bodies = createBodies();
    const firstBatchResponse = await apiRequest("/api/v1/batches", admin, {
      method: "POST",
      body: {
        ...bodies.batches,
        name: `Trainer assignment first ${crypto.randomUUID()}`,
        trainerId: null,
      },
    });
    const secondBatchResponse = await apiRequest("/api/v1/batches", admin, {
      method: "POST",
      body: {
        ...bodies.batches,
        name: `Trainer assignment second ${crypto.randomUUID()}`,
        trainerId: null,
      },
    });
    expect(firstBatchResponse.status).toBe(201);
    expect(secondBatchResponse.status).toBe(201);
    const firstBatchId = String((await responseData(firstBatchResponse)).id);
    const secondBatchId = String((await responseData(secondBatchResponse)).id);

    const created = await apiRequest("/api/v1/trainers", admin, {
      method: "POST",
      body: { ...createBodies().trainers, batchIds: [firstBatchId, secondBatchId] },
    });
    expect(created.status).toBe(201);
    const trainerId = String((await responseData(created)).id);
    const assigned = await database.prepare(
      "SELECT id, trainer_id FROM batches WHERE id IN (?, ?)",
    ).bind(firstBatchId, secondBatchId).all<{ id: string; trainer_id: string | null }>();
    expect(Object.fromEntries(assigned.results?.map((row) => [row.id, row.trainer_id]) ?? []))
      .toEqual({ [firstBatchId]: trainerId, [secondBatchId]: trainerId });

    const conflict = await apiRequest("/api/v1/trainers", admin, {
      method: "POST",
      body: { ...createBodies().trainers, batchIds: [firstBatchId] },
    });
    expect(conflict.status).toBe(409);

    const updated = await apiRequest(`/api/v1/trainers/${trainerId}`, admin, {
      method: "PUT",
      body: { batchIds: [secondBatchId] },
    });
    expect(updated.status).toBe(200);
    const afterUpdate = await database.prepare(
      "SELECT id, trainer_id FROM batches WHERE id IN (?, ?)",
    ).bind(firstBatchId, secondBatchId).all<{ id: string; trainer_id: string | null }>();
    expect(Object.fromEntries(afterUpdate.results?.map((row) => [row.id, row.trainer_id]) ?? []))
      .toEqual({ [firstBatchId]: null, [secondBatchId]: trainerId });

    const cleared = await apiRequest(`/api/v1/trainers/${trainerId}`, admin, {
      method: "PUT",
      body: { batchIds: [] },
    });
    expect(cleared.status).toBe(200);
    const afterClear = await database.prepare(
      "SELECT trainer_id FROM batches WHERE id = ?",
    ).bind(secondBatchId).first<{ trainer_id: string | null }>();
    expect(afterClear?.trainer_id).toBeNull();
  });

  it("creates trainer accounts, enforces unique login IDs, and limits reset to admins", async () => {
    const body = createBodies().trainers;
    const created = await apiRequest("/api/v1/trainers", actorFor("admin"), {
      method: "POST",
      body,
    });
    expect(created.status).toBe(201);
    const createdData = await responseData(created);
    const trainerId = String(createdData.id);
    const credentials = createdData.credentials as { loginId: string; temporaryPassword: string };
    expect(createdData).not.toHaveProperty("password_hash");
    const login = await apiRequest("/api/v1/auth/login", { role: "unauthenticated" }, {
      method: "POST",
      body: { identifier: credentials.loginId, password: credentials.temporaryPassword },
    });
    expect(login.status).toBe(200);
    const trainerMe = await apiRequest("/api/v1/auth/me", {
      role: "teacher",
      cookie: login.headers.get("set-cookie")?.split(";")[0],
    });
    expect(await trainerMe.json()).toMatchObject({
      data: { role: "teacher", mustChangePassword: true },
    });
    const duplicate = await apiRequest("/api/v1/trainers", actorFor("admin"), {
      method: "POST",
      body: { ...createBodies().trainers, loginId: credentials.loginId.toUpperCase() },
    });
    expect(duplicate.status).toBe(409);

    const reset = await apiRequest(`/api/v1/trainers/${trainerId}/reset-password`, actorFor("admin"), {
      method: "POST",
    });
    expect(reset.status).toBe(200);
    expect(await reset.json()).toMatchObject({
      data: { loginId: credentials.loginId, temporaryPassword: expect.any(String) },
    });
    const audit = await database.prepare(
      "SELECT details FROM audit_log WHERE entity_id = ?",
    ).bind(trainerId).all<{ details: string }>();
    expect(audit.results?.every((row) =>
      !row.details.includes(credentials.temporaryPassword),
    )).toBe(true);
    await expectRoleMatrix(getFixtures().actors, {
      unauthenticated: 401,
      admin: 200,
      teacher: 403,
      student: 403,
    }, (actor) => apiRequest(`/api/v1/trainers/${trainerId}/reset-password`, actor, {
      method: "POST",
    }));

    const student = await apiRequest("/api/v1/students", actorFor("admin"), {
      method: "POST",
      body: { ...createBodies().students, batchId: null, courseId: null },
    });
    const studentId = String((await responseData(student)).id);
    await expectRoleMatrix(getFixtures().actors, {
      unauthenticated: 401,
      admin: 200,
      teacher: 403,
      student: 403,
    }, (actor) => apiRequest(`/api/v1/students/${studentId}/reset-password`, actor, {
      method: "POST",
    }));
  });

  it("guards archives, disables linked users, restores records, and audits mutations", async () => {
    const fixtures = getFixtures();
    const admin = actorFor("admin");
    const studentActor = actorFor("student");
    for (const resource of ["batches", "trainers", "courses"] as const) {
      const id = resource === "batches"
        ? fixtures.batchId
        : resource === "trainers"
          ? fixtures.trainerId
          : fixtures.courseId;
      await expectRoleMatrix(getFixtures().actors, {
        unauthenticated: 401,
        admin: 409,
        teacher: 403,
        student: 403,
      }, (actor) => apiRequest(`/api/v1/${resource}/${id}`, actor, { method: "DELETE" }));
    }

    const studentId = fixtures.users.student.studentId!;
    const archivedStudent = await apiRequest(`/api/v1/students/${studentId}`, admin, {
      method: "DELETE",
    });
    expect(archivedStudent.status).toBe(204);
    expect((await apiRequest("/api/v1/auth/me", studentActor)).status).toBe(401);
    const disabled = await database.prepare("SELECT status FROM users WHERE student_id = ?")
      .bind(studentId).first<{ status: string }>();
    expect(disabled?.status).toBe("disabled");
    const archivedList = await apiRequest("/api/v1/students?includeArchived=true", admin);
    const archivedBody = await archivedList.json() as { data: Array<{ id: string }> };
    expect(archivedBody.data.some((row) => row.id === studentId)).toBe(true);
    const defaultList = await apiRequest("/api/v1/students", admin);
    const defaultBody = await defaultList.json() as { data: Array<{ id: string }> };
    expect(defaultBody.data.some((row) => row.id === studentId)).toBe(false);

    const restoredStudent = await apiRequest(`/api/v1/students/${studentId}/restore`, admin, {
      method: "POST",
    });
    expect(restoredStudent.status).toBe(200);
    const enabled = await database.prepare("SELECT status FROM users WHERE student_id = ?")
      .bind(studentId).first<{ status: string }>();
    expect(enabled?.status).toBe("active");
    const renewedSession = await createSession(database, fixtures.users.student.id);
    studentActor.cookie = `__Host-vasid=${renewedSession.token}`;

    const audit = await database.prepare(
      "SELECT action, entity, details FROM audit_log WHERE entity_id = ? ORDER BY at DESC LIMIT 2",
    ).bind(studentId).all<{ action: string; entity: string; details: string }>();
    expect(audit.results?.map((row) => row.action).sort()).toEqual(["archived", "restored"]);
    expect(audit.results?.every((row) => row.entity === "student")).toBe(true);

    await expectRoleMatrix(getFixtures().actors, {
      unauthenticated: 401,
      admin: 204,
      teacher: 403,
      student: 403,
    }, (actor) => apiRequest(`/api/v1/students/${fixtures.target.studentId}`, actor, {
      method: "DELETE",
    }));

    const facility = await apiRequest("/api/v1/facilities", admin, {
      method: "POST",
      body: createBodies().facilities,
    });
    const facilityId = String((await responseData(facility)).id);
    await expectRoleMatrix(getFixtures().actors, {
      unauthenticated: 401,
      admin: 204,
      teacher: 403,
      student: 403,
    }, (actor) => apiRequest(`/api/v1/facilities/${facilityId}`, actor, {
      method: "DELETE",
    }));

    const notice = await apiRequest("/api/v1/notices", admin, {
      method: "POST",
      body: createBodies().notices,
    });
    const noticeId = String((await responseData(notice)).id);
    await expectRoleMatrix(getFixtures().actors, {
      unauthenticated: 401,
      admin: 204,
      teacher: 403,
      student: 403,
    }, (actor) => apiRequest(`/api/v1/notices/${noticeId}`, actor, { method: "DELETE" }));

    const timetable = await apiRequest("/api/v1/timetable", admin, {
      method: "POST",
      body: createBodies().timetable,
    });
    const timetableId = String((await responseData(timetable)).id);
    await expectRoleMatrix(getFixtures().actors, {
      unauthenticated: 401,
      admin: 204,
      teacher: 403,
      student: 403,
    }, (actor) => apiRequest(`/api/v1/timetable/${timetableId}`, actor, { method: "DELETE" }));
  });

  it("uses the role matrix for every restore endpoint", async () => {
    const admin = actorFor("admin");
    const bodies = createBodies();
    const course = await apiRequest("/api/v1/courses", admin, {
      method: "POST",
      body: { name: `Restorable course ${crypto.randomUUID()}` },
    });
    const trainer = await apiRequest("/api/v1/trainers", admin, {
      method: "POST",
      body: createBodies().trainers,
    });
    const batch = await apiRequest("/api/v1/batches", admin, {
      method: "POST",
      body: {
        ...bodies.batches,
        name: `Restorable batch ${crypto.randomUUID()}`,
        trainerId: null,
      },
    });
    const student = await apiRequest("/api/v1/students", admin, {
      method: "POST",
      body: { ...bodies.students, batchId: null, courseId: null },
    });
    const records = [
      ["courses", String((await responseData(course)).id)],
      ["trainers", String((await responseData(trainer)).id)],
      ["batches", String((await responseData(batch)).id)],
      ["students", String((await responseData(student)).id)],
    ] as const;
    for (const [resource, id] of records) {
      let linkedUserId: string | null = null;
      if (resource === "students" || resource === "trainers") {
        const userColumn = resource === "students" ? "student_id" : "trainer_id";
        const linkedUser = await database.prepare(`SELECT id FROM users WHERE ${userColumn} = ?`)
          .bind(id).first<{ id: string }>();
        linkedUserId = linkedUser?.id ?? null;
        if (linkedUserId) await createSession(database, linkedUserId);
      }
      expect((await apiRequest(`/api/v1/${resource}/${id}`, admin, { method: "DELETE" })).status)
        .toBe(204);
      if (linkedUserId) {
        const state = await database.prepare(
          "SELECT status, (SELECT COUNT(*) FROM sessions WHERE user_id = users.id) AS sessions FROM users WHERE id = ?",
        ).bind(linkedUserId).first<{ status: string; sessions: number }>();
        expect(state).toEqual({ status: "disabled", sessions: 0 });
      }
      await expectRoleMatrix(getFixtures().actors, {
        unauthenticated: 401,
        admin: 200,
        teacher: 403,
        student: 403,
      }, (actor) => apiRequest(`/api/v1/${resource}/${id}/restore`, actor, {
        method: "POST",
      }));
      if (linkedUserId) {
        const restored = await database.prepare("SELECT status FROM users WHERE id = ?")
          .bind(linkedUserId).first<{ status: string }>();
        expect(restored?.status).toBe("active");
      }
    }
  });

  it("supports search, sort, pagination, and admin-only archived records", async () => {
    const admin = actorFor("admin");
    const caseSensitiveName = `Case-sensitive ${crypto.randomUUID()}`;
    expect((await apiRequest("/api/v1/courses", admin, {
      method: "POST",
      body: { name: caseSensitiveName },
    })).status).toBe(201);
    expect((await apiRequest("/api/v1/courses", admin, {
      method: "POST",
      body: { name: caseSensitiveName.toLowerCase() },
    })).status).toBe(409);

    const course = await apiRequest("/api/v1/courses", actorFor("admin"), {
      method: "POST",
      body: { name: "Searchable course" },
    });
    expect(course.status).toBe(201);
    const secondCourse = await apiRequest("/api/v1/courses", actorFor("admin"), {
      method: "POST",
      body: { name: "Searchable second course" },
    });
    expect(secondCourse.status).toBe(201);
    const page = await apiRequest("/api/v1/courses?page=1&pageSize=1&search=Searchable&sort=name:asc", actorFor("admin"));
    expect(await page.json()).toMatchObject({
      data: [{ name: "Searchable course" }],
      meta: { total: 2, page: 1, pageSize: 1 },
    });
    const secondPage = await apiRequest("/api/v1/courses?page=2&pageSize=1&search=Searchable&sort=name:asc", actorFor("admin"));
    expect(await secondPage.json()).toMatchObject({
      data: [{ name: "Searchable second course" }],
      meta: { total: 2, page: 2, pageSize: 1 },
    });
    const includeArchived = await apiRequest(
      "/api/v1/students?includeArchived=true",
      actorFor("teacher"),
    );
    expect(includeArchived.status).toBe(403);
  });

  it("rejects overlapping scheduled timetable entries unless forced by an admin", async () => {
    const body = createBodies().timetable;
    const first = await apiRequest("/api/v1/timetable", actorFor("admin"), {
      method: "POST",
      body,
    });
    expect(first.status).toBe(201);
    const conflict = await apiRequest("/api/v1/timetable", actorFor("admin"), {
      method: "POST",
      body: { ...body, startTime: "15:30", endTime: "16:30" },
    });
    expect(conflict.status).toBe(409);
    const forced = await apiRequest("/api/v1/timetable?force=true", actorFor("admin"), {
      method: "POST",
      body: { ...body, startTime: "15:30", endTime: "16:30" },
    });
    expect(forced.status).toBe(201);
  });
});
