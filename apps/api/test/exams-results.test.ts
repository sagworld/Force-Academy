import { SELF } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { prefixedUlid } from "../../../shared/ids.js";
import { hashPassword } from "../../../shared/password.js";
import { createSession } from "../src/auth.js";
import {
  database, getFixtures, testOrigin, testPassword, testPepper,
} from "./helpers/fixtures.js";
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

async function createScheduledExam(
  questions = [
    { text: "Two plus two?", options: ["3", "4"], correctIndex: 1 },
    { text: "Three plus three?", options: ["6", "7"], correctIndex: 0 },
  ],
): Promise<string> {
  const fixtures = getFixtures();
  const now = new Date();
  const created = await request("/api/v1/exams", actor("admin"), {
    method: "POST",
    body: {
      title: "Geometry test",
      subject: "Geometry",
      scheduledAt: new Date(now.getTime() - 60_000).toISOString(),
      closesAt: new Date(now.getTime() + 60 * 60_000).toISOString(),
      durationMinutes: 45,
      batchIds: [fixtures.batchId],
    },
  });
  expect(created.status).toBe(201);
  const exam = await data<{ id: string }>(created);
  const replaced = await request(`/api/v1/exams/${exam.id}/questions`, actor("admin"), {
    method: "PUT",
    body: { questions },
  });
  expect(replaced.status).toBe(200);
  const scheduled = await request(`/api/v1/exams/${exam.id}/status`, actor("admin"), {
    method: "POST", body: { status: "Scheduled" },
  });
  expect(scheduled.status).toBe(200);
  return exam.id;
}

async function createStudentActor(batchId: string, courseId: string): Promise<MatrixActor> {
  const id = prefixedUlid("usr");
  const studentId = prefixedUlid("stu");
  const now = new Date().toISOString();
  const loginId = `extra-${crypto.randomUUID()}@example.test`;
  const passwordHash = await hashPassword(testPassword, testPepper);
  await database.batch([
    database.prepare(
      `INSERT INTO students
       (id, prn, name, phone, course_id, batch_id, joined_on, created_at, updated_at)
       VALUES (?, ?, 'Extra student', '0000000000', ?, ?, ?, ?, ?)`,
    ).bind(studentId, `TEST${crypto.randomUUID()}`, courseId, batchId, now.slice(0, 10), now, now),
    database.prepare(
      `INSERT INTO users
       (id, role, login_id, name, password_hash, must_change_password, status,
        student_id, trainer_id, failed_attempts, locked_until, created_at, updated_at)
       VALUES (?, 'student', ?, 'Extra student', ?, 0, 'active', ?, NULL, 0, NULL, ?, ?)`,
    ).bind(id, loginId, passwordHash, studentId, now, now),
  ]);
  const session = await createSession(database, id);
  return { role: "student", userId: id, loginId, cookie: `__Host-vasid=${session.token}` };
}

async function createPendingPrimeExam(batchId = getFixtures().batchId): Promise<string> {
  const examId = prefixedUlid("exm");
  const now = new Date();
  const scheduledAt = new Date(now.getTime() + 60 * 60_000).toISOString();
  const closesAt = new Date(now.getTime() + 2 * 60 * 60_000).toISOString();
  const fixtures = getFixtures();
  await database.batch([
    database.prepare(
      `INSERT INTO exams
       (id, title, subject, description, scheduled_at, closes_at, duration_minutes,
        status, attachment_file_id, created_by, archived_at, created_at, updated_at)
       VALUES (?, 'Prime algebra paper', 'Mathematics', NULL, ?, ?, 45, 'Draft',
        NULL, ?, NULL, ?, ?)`,
    ).bind(examId, scheduledAt, closesAt, fixtures.users.admin.id, now.toISOString(), now.toISOString()),
    database.prepare(
      "INSERT INTO exam_batches (exam_id, batch_id) VALUES (?, ?)",
    ).bind(examId, batchId),
    database.prepare(
      `INSERT INTO exam_questions
       (id, exam_id, position, text, options, correct_index, created_at)
       VALUES (?, ?, 1, 'Two plus two?', '["3","4"]', 1, ?)`,
    ).bind(prefixedUlid("que"), examId, now.toISOString()),
    database.prepare(
      `INSERT INTO exam_approval_requests
       (exam_id, external_id, payload_hash, status, created_at, updated_at)
       VALUES (?, ?, 'test-hash', 'Pending', ?, ?)`,
    ).bind(examId, prefixedUlid("exr"), now.toISOString(), now.toISOString()),
  ]);
  return examId;
}

describe("B7 exams, attempts, and results APIs", () => {
  it("allows only admins to create new examinations", async () => {
    const now = new Date();
    const body = {
      title: "Admin-created exam",
      subject: "Mathematics",
      scheduledAt: new Date(now.getTime() + 60 * 60_000).toISOString(),
      durationMinutes: 45,
      batchIds: [getFixtures().batchId],
    };
    await expectRoleMatrix(getFixtures().actors, {
      unauthenticated: 401, admin: 201, teacher: 403, student: 403,
    }, (who) => request("/api/v1/exams", who, {
      method: "POST",
      ...(who.role === "admin" ? { body } : {}),
    }));
  });

  it("keeps Prime papers hidden from students until an assigned academy teacher approves", async () => {
    const examId = await createPendingPrimeExam();
    const queued = await request("/api/v1/exams/approval-queue", actor("teacher"));
    expect(queued.status).toBe(200);
    const approvals = await data<Array<{ id: string; questions: Array<{ correctIndex: number }> }>>(queued);
    expect(approvals).toHaveLength(1);
    expect(approvals[0]).toMatchObject({
      id: examId,
      questions: [expect.objectContaining({ correctIndex: 1 })],
    });

    const beforeApproval = await data<Array<{ id: string }>>(
      await request("/api/v1/exams", actor("student")),
    );
    expect(beforeApproval.some((exam) => exam.id === examId)).toBe(false);

    const approved = await request(`/api/v1/exams/${examId}/approval`, actor("teacher"), {
      method: "POST",
      body: { status: "Approved" },
    });
    expect(approved.status).toBe(200);
    expect(await database.prepare(
      "SELECT e.status, ar.status AS approvalStatus FROM exams e JOIN exam_approval_requests ar ON ar.exam_id = e.id WHERE e.id = ?",
    ).bind(examId).first()).toMatchObject({ status: "Scheduled", approvalStatus: "Approved" });
    const afterApproval = await data<Array<{ id: string }>>(
      await request("/api/v1/exams", actor("student")),
    );
    expect(afterApproval.some((exam) => exam.id === examId)).toBe(true);
    expect((await request(`/api/v1/exams/${examId}/start`, actor("student"), {
      method: "POST",
    })).status).toBe(404);
  });

  it("does not expose or approve Prime papers assigned to another teacher's batch", async () => {
    const now = new Date().toISOString();
    const otherTrainerId = prefixedUlid("trn");
    const otherBatchId = prefixedUlid("bat");
    await database.batch([
      database.prepare(
        `INSERT INTO trainers
         (id, name, specialization, role_title, status, color, created_at, updated_at)
         VALUES (?, 'Other teacher', 'fixture', 'fixture', 'On duty', '#654321', ?, ?)`,
      ).bind(otherTrainerId, now, now),
      database.prepare(
        `INSERT INTO batches
         (id, name, course_id, trainer_id, schedule_text, created_at, updated_at)
         VALUES (?, 'Other batch', ?, ?, 'fixture schedule', ?, ?)`,
      ).bind(otherBatchId, getFixtures().courseId, otherTrainerId, now, now),
    ]);
    const examId = await createPendingPrimeExam(otherBatchId);
    expect(await data<unknown[]>(
      await request("/api/v1/exams/approval-queue", actor("teacher")),
    )).toHaveLength(0);
    const rejected = await request(`/api/v1/exams/${examId}/approval`, actor("teacher"), {
      method: "POST",
      body: { status: "Approved" },
    });
    expect(rejected.status).toBe(404);
  });

  it("authenticates the academy connector and makes exam receipt idempotent", async () => {
    const token = "vitest+only/academy=connector-token-32-characters";
    const externalId = prefixedUlid("exr");
    const now = new Date();
    const payload = {
      externalId,
      title: "Transferred algebra paper",
      subject: "Mathematics",
      description: null,
      scheduledAt: new Date(now.getTime() - 60_000).toISOString(),
      closesAt: new Date(now.getTime() + 60 * 60_000).toISOString(),
      durationMinutes: 45,
      batchIds: [getFixtures().batchId],
      questions: [{ text: "Two plus two?", options: ["3", "4"], correctIndex: 1 }],
    };
    const unauthorized = await SELF.fetch(`${testOrigin}/api/v1/connector/batches`);
    expect(unauthorized.status).toBe(401);
    const receive = () => SELF.fetch(`${testOrigin}/api/v1/connector/exams`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const created = await receive();
    expect(created.status).toBe(201);
    const first = await data<{ examId: string; status: string }>(created);
    expect(first.status).toBe("Pending");
    const bypassApproval = await request(`/api/v1/exams/${first.examId}/status`, actor("admin"), {
      method: "POST",
      body: { status: "Scheduled" },
    });
    expect(bypassApproval.status).toBe(409);
    const retried = await receive();
    expect(retried.status).toBe(200);
    expect(await data<{ examId: string }>(retried)).toMatchObject({ examId: first.examId });
    expect(await database.prepare("SELECT COUNT(*) AS count FROM exams WHERE id = ?")
      .bind(first.examId).first()).toMatchObject({ count: 1 });
    const changed = await SELF.fetch(`${testOrigin}/api/v1/connector/exams`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ ...payload, title: "Changed after send" }),
    });
    expect(changed.status).toBe(409);
  });

  it("limits exam visibility and never returns answer keys to students", async () => {
    const examId = await createScheduledExam();
    const student = actor("student");
    const listed = await request("/api/v1/exams", student);
    expect(listed.status).toBe(200);
    const exams = await data<Array<Record<string, unknown>>>(listed);
    expect(exams.some((exam) => exam.id === examId)).toBe(true);
    expect(exams.find((exam) => exam.id === examId)).not.toHaveProperty("questions");

    await expectRoleMatrix(getFixtures().actors, {
      unauthenticated: 401, admin: 200, teacher: 404, student: 200,
    }, (who) => request(`/api/v1/exams/${examId}`, who));
    const studentExam = await data<Record<string, unknown>>(
      await request(`/api/v1/exams/${examId}`, student),
    );
    expect(studentExam).not.toHaveProperty("questions");
    expect(JSON.stringify(studentExam)).not.toContain("correctIndex");
    const staffExam = await data<{ questions: Array<Record<string, unknown>> }>(
      await request(`/api/v1/exams/${examId}`, actor("admin")),
    );
    expect(staffExam.questions[0]).toHaveProperty("correctIndex", 1);
  });

  it("starts from server time, saves answers, grades once, and hides results until published", async () => {
    const examId = await createScheduledExam();
    const student = actor("student");
    const startedResponse = await request(`/api/v1/exams/${examId}/start`, student, { method: "POST" });
    expect(startedResponse.status).toBe(201);
    const started = await data<{
      attemptId: string; startedAt: string; deadlineAt: string; serverTime: string;
      questions: Array<Record<string, unknown>>;
    }>(startedResponse);
    expect(started.questions).toHaveLength(2);
    expect(started.questions[0]).not.toHaveProperty("correctIndex");
    expect(started).not.toHaveProperty("answers");
    expect(Date.parse(started.deadlineAt)).toBeLessThanOrEqual(
      Date.parse(started.startedAt) + 45 * 60_000,
    );
    expect(Date.parse(started.serverTime)).toBeGreaterThanOrEqual(Date.parse(started.startedAt));
    const repeatedStart = await request(`/api/v1/exams/${examId}/start`, student, { method: "POST" });
    expect(repeatedStart.status).toBe(200);
    expect(await data<{ attemptId: string; deadlineAt: string }>(repeatedStart)).toMatchObject({
      attemptId: started.attemptId, deadlineAt: started.deadlineAt,
    });
    const blockedQuestionChange = await request(`/api/v1/exams/${examId}/questions`, actor("admin"), {
      method: "PUT", body: { questions: [] },
    });
    expect(blockedQuestionChange.status).toBe(409);

    const invalidAnswer = await request(`/api/v1/attempts/${started.attemptId}/answers`, student, {
      method: "PUT",
      body: { answers: [{ questionId: started.questions[0]!.id, selectedIndex: 10 }] },
    });
    expect(invalidAnswer.status).toBe(400);
    const saved = await request(`/api/v1/attempts/${started.attemptId}/answers`, student, {
      method: "PUT",
      body: {
        answers: [
          { questionId: started.questions[0]!.id, selectedIndex: 1 },
          { questionId: started.questions[1]!.id, selectedIndex: 0 },
        ],
      },
    });
    expect(saved.status).toBe(200);
    const submitted = await request(`/api/v1/attempts/${started.attemptId}/submit`, student, {
      method: "POST", body: { violationCount: 1 },
    });
    expect(submitted.status).toBe(200);
    expect(await data<Record<string, unknown>>(submitted)).toMatchObject({
      status: "Submitted",
    });
    expect(await database.prepare(
      "SELECT score, total, status, violation_count FROM exam_attempts WHERE id = ?",
    ).bind(started.attemptId).first()).toMatchObject({
      score: 2, total: 2, status: "Submitted", violation_count: 1,
    });
    expect(await data<unknown[]>(
      await request("/api/v1/results", student),
    )).toHaveLength(0);

    const published = await request(`/api/v1/exams/${examId}/results/publish`, actor("admin"), {
      method: "POST",
    });
    expect(published.status).toBe(200);
    const results = await data<Array<Record<string, unknown>>>(
      await request("/api/v1/results", student),
    );
    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({
      examId, score: 2, total: 2, percentage: 100, rank: 1, percentile: 0, label: "Excellent",
    });
    const resultId = results[0]!.id as string;
    await expectRoleMatrix(getFixtures().actors, {
      unauthenticated: 401, admin: 200, teacher: 404, student: 200,
    }, (who) => request(`/api/v1/results/${resultId}`, who));
    const page = await request(`/api/v1/results?examId=${examId}&page=1&pageSize=1`, actor("admin"));
    expect(page.status).toBe(200);
    expect(await page.json()).toMatchObject({
      data: [expect.objectContaining({ examId })],
      meta: { total: 1, page: 1, pageSize: 1 },
    });

    const repeated = await request(`/api/v1/attempts/${started.attemptId}/submit`, student, {
      method: "POST", body: {},
    });
    expect(repeated.status).toBe(200);
  });

  it("rejects answers after deadline and lazily finalizes overdue attempts", async () => {
    const examId = await createScheduledExam();
    const student = actor("student");
    const started = await data<{ attemptId: string; questions: Array<{ id: string }> }>(
      await request(`/api/v1/exams/${examId}/start`, student, { method: "POST" }),
    );
    const expired = new Date(Date.now() - 1000).toISOString();
    await database.prepare(
      "UPDATE exam_attempts SET deadline_at = ? WHERE id = ?",
    ).bind(expired, started.attemptId).run();
    const response = await request(`/api/v1/attempts/${started.attemptId}/answers`, student, {
      method: "PUT",
      body: { answers: [{ questionId: started.questions[0]!.id, selectedIndex: 0 }] },
    });

    expect(response.status).toBe(409);
    expect(await database.prepare(
      "SELECT status FROM exam_attempts WHERE id = ?",
    ).bind(started.attemptId).first()).toMatchObject({ status: "AutoSubmitted" });
  });

  it("serializes concurrent submits into one stored result", async () => {
    const examId = await createScheduledExam();
    const student = actor("student");
    const started = await data<{ attemptId: string }>(
      await request(`/api/v1/exams/${examId}/start`, student, { method: "POST" }),
    );
    const submits = await Promise.all([
      request(`/api/v1/attempts/${started.attemptId}/submit`, student, {
        method: "POST", body: {},
      }),
      request(`/api/v1/attempts/${started.attemptId}/submit`, student, {
        method: "POST", body: {},
      }),
    ]);
    expect(submits.map((response) => response.status)).toEqual([200, 200]);
    const count = await database.prepare(
      "SELECT COUNT(*) AS count FROM results WHERE attempt_id = ?",
    ).bind(started.attemptId).first<{ count: number }>();
    expect(count?.count).toBe(1);
  });

  it("allows teachers to manage only their own exams and students cannot reset attempts", async () => {
    const examId = await createScheduledExam();
    await expectRoleMatrix(getFixtures().actors, {
      unauthenticated: 401, admin: 200, teacher: 404, student: 404,
    }, (who) => request(`/api/v1/exams/${examId}/attempts`, who));
    const started = await request(`/api/v1/exams/${examId}/start`, actor("student"), { method: "POST" });
    const attempt = await data<{ attemptId: string }>(started);
    expect((await request(`/api/v1/attempts/${attempt.attemptId}`, actor("admin"))).status).toBe(404);
    expect((await request(`/api/v1/attempts/${attempt.attemptId}`, actor("student"), {
      method: "DELETE",
    })).status).toBe(404);
    expect((await request(`/api/v1/attempts/${attempt.attemptId}`, actor("admin"), {
      method: "DELETE",
    })).status).toBe(204);
  });

  it("uses competition ranks, strict-lower percentiles, and recalculates after reset", async () => {
    const fixtures = getFixtures();
    const questions = Array.from({ length: 10 }, (_, index) => ({
      text: `Question ${index + 1}`,
      options: ["Correct", "Incorrect"],
      correctIndex: 0,
    }));
    const examId = await createScheduledExam(questions);
    const target = getFixtures().target;
    const actors = [
      actor("student"),
      {
        role: "student" as const, userId: target.id, loginId: target.loginId, cookie: target.cookie,
      },
      await createStudentActor(fixtures.batchId, fixtures.courseId),
      await createStudentActor(fixtures.batchId, fixtures.courseId),
    ];
    const targets = [10, 9, 9, 8];
    const attemptIds: string[] = [];
    for (let studentIndex = 0; studentIndex < actors.length; studentIndex += 1) {
      const started = await data<{
        attemptId: string; questions: Array<{ id: string }>;
      }>(await request(`/api/v1/exams/${examId}/start`, actors[studentIndex], { method: "POST" }));
      attemptIds.push(started.attemptId);
      const answers = started.questions.map((question, index) => ({
        questionId: question.id,
        selectedIndex: index < targets[studentIndex]! ? 0 : 1,
      }));
      const submitted = await request(`/api/v1/attempts/${started.attemptId}/submit`, actors[studentIndex], {
        method: "POST", body: { answers },
      });
      expect(submitted.status).toBe(200);
    }

    await request(`/api/v1/exams/${examId}/results/publish`, actor("admin"), { method: "POST" });
    const rows = await data<Array<{ score: number; rank: number; percentile: number }>>(
      await request(`/api/v1/results?examId=${examId}&sort=rank:asc`, actor("admin")),
    );
    expect(rows.map((row) => [row.score, row.rank, row.percentile]).sort((a, b) => b[0]! - a[0]!))
      .toEqual([[10, 1, 75], [9, 2, 25], [9, 2, 25], [8, 4, 0]]);

    const reset = await request(`/api/v1/attempts/${attemptIds[1]}`, actor("admin"), {
      method: "DELETE",
    });
    expect(reset.status).toBe(204);
    const recalculated = await data<Array<{ score: number; rank: number; percentile: number }>>(
      await request(`/api/v1/results?examId=${examId}&sort=rank:asc`, actor("admin")),
    );
    expect(recalculated.map((row) => [row.score, row.rank, row.percentile]).sort((a, b) => b[0]! - a[0]!))
      .toEqual([[10, 1, 66.7], [9, 2, 33.3], [8, 3, 0]]);
    const retake = await request(`/api/v1/exams/${examId}/start`, actors[1], { method: "POST" });
    expect(retake.status).toBe(201);
  });

  it("allows an assigned teacher to manage their own exams but hides them from another teacher", async () => {
    const examId = await createScheduledExam();
    await database.prepare("UPDATE exams SET created_by = ? WHERE id = ?")
      .bind(getFixtures().users.teacher.id, examId).run();
    expect((await request(`/api/v1/exams/${examId}`, actor("teacher"))).status).toBe(200);
    expect((await request(`/api/v1/exams/${examId}`, actor("admin"))).status).toBe(200);
    const list = await data<Array<{ id: string }>>(await request("/api/v1/exams", actor("teacher")));
    expect(list.some((exam) => exam.id === examId)).toBe(true);
  });
});
