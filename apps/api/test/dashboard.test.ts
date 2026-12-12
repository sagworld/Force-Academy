import { SELF } from "cloudflare:test";
import { describe, expect, it, vi } from "vitest";
import { istDateKey } from "../../../shared/dates.js";
import { prefixedUlid } from "../../../shared/ids.js";
import { database, getFixtures, testOrigin } from "./helpers/fixtures.js";
import { expectRoleMatrix, type MatrixActor } from "./helpers/role-matrix.js";

function actor(role: "admin" | "teacher" | "student"): MatrixActor {
  const found = getFixtures().actors.find((item) => item.role === role);
  if (!found) throw new Error(`Missing ${role} fixture`);
  return found;
}

function request(path: string, who: MatrixActor = { role: "unauthenticated" }): Promise<Response> {
  const headers = new Headers({ Origin: testOrigin });
  if (who.cookie) headers.set("Cookie", who.cookie);
  return SELF.fetch(`${testOrigin}${path}`, { headers });
}

async function data<T>(response: Response): Promise<T> {
  const body = await response.json() as { data: T };
  return body.data;
}

function today(): string {
  return istDateKey(new Date(), "Asia/Kolkata");
}

function weekday(): string {
  return new Intl.DateTimeFormat("en-US", { weekday: "long", timeZone: "Asia/Kolkata" })
    .format(new Date());
}

async function seedDashboard(): Promise<void> {
  const fixtures = getFixtures();
  const now = new Date();
  const at = now.toISOString();
  const future = new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString();
  const adminId = fixtures.users.admin.id;
  const teacherId = fixtures.users.teacher.id;
  const studentId = fixtures.users.student.studentId!;
  const otherStudentId = fixtures.target.studentId!;
  const examId = prefixedUlid("exm");
  await database.batch([
    database.prepare(
      `INSERT INTO attendance
       (id, student_id, batch_id, date, status, marked_by, marked_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'Present', ?, ?, ?, ?)`,
    ).bind(prefixedUlid("att"), studentId, fixtures.batchId, today(), adminId, at, at, at),
    database.prepare(
      `INSERT INTO attendance
       (id, student_id, batch_id, date, status, marked_by, marked_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'Absent', ?, ?, ?, ?)`,
    ).bind(prefixedUlid("att"), otherStudentId, fixtures.batchId, today(), adminId, at, at, at),
    database.prepare(
      `INSERT INTO attendance
       (id, student_id, batch_id, date, status, marked_by, marked_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'Late', ?, ?, ?, ?)`,
    ).bind(prefixedUlid("att"), studentId, fixtures.batchId, dateOffset(today(), -1), adminId, at, at, at),
    database.prepare(
      `INSERT INTO fee_plans (student_id, total_paise, updated_by, created_at, updated_at)
       VALUES (?, 1000, ?, ?, ?)`,
    ).bind(studentId, adminId, at, at),
    database.prepare(
      `INSERT INTO payments
       (id, student_id, receipt_no, amount_paise, status, paid_on, due_on, method,
        reference, description, balance_after_paise, overpaid_paise, created_by, created_at, updated_at)
       VALUES (?, ?, ?, 250, 'Paid', ?, NULL, 'UPI', NULL, 'Seeded payment', 750, 0, ?, ?, ?)`,
    ).bind(prefixedUlid("pay"), studentId, `SCA-${today().slice(0, 7).replace("-", "")}-0001`, today(), adminId, at, at),
    database.prepare(
      `INSERT INTO admissions
       (id, code, name, phone, course_id, batch_id, status, applied_on, created_at, updated_at)
       VALUES (?, ?, 'New applicant', '4444444444', ?, ?, 'New', ?, ?, ?)`,
    ).bind(prefixedUlid("adm"), `ADM${crypto.randomUUID()}`, fixtures.courseId, fixtures.batchId, today(), at, at),
    database.prepare(
      `INSERT INTO exams
       (id, title, subject, scheduled_at, duration_minutes, status, created_by, created_at, updated_at)
       VALUES (?, 'Dashboard exam', 'Maths', ?, 30, 'Scheduled', ?, ?, ?)`,
    ).bind(examId, future, teacherId, at, at),
    database.prepare(
      "INSERT INTO exam_batches (exam_id, batch_id) VALUES (?, ?)",
    ).bind(examId, fixtures.batchId),
    database.prepare(
      `INSERT INTO student_selections
       (id, student_id, post, created_by, created_at, updated_at)
       VALUES (?, ?, 'Forward', ?, ?, ?), (?, ?, 'Captain', ?, ?, ?)`,
    ).bind(
      prefixedUlid("sel"), studentId, adminId, at, at,
      prefixedUlid("sel"), studentId, adminId, at, at,
    ),
    database.prepare(
      `INSERT INTO timetable_entries
       (id, title, activity_type, batch_id, trainer_id, day_of_week, start_time, end_time,
        location, status, created_at, updated_at)
       VALUES (?, 'Morning run', 'Training', ?, ?, ?, '06:00', '07:00', 'Field', 'Scheduled', ?, ?)`,
    ).bind(prefixedUlid("tmt"), fixtures.batchId, fixtures.trainerId, weekday(), at, at),
    database.prepare(
      `INSERT INTO ground_logs
       (id, student_id, batch_id, date, runs, shot_put, other, notes, created_by, created_at, updated_at)
       VALUES (?, ?, ?, ?, '[]', '[]', '[]', NULL, ?, ?, ?)`,
    ).bind(prefixedUlid("grd"), studentId, fixtures.batchId, today(), adminId, at, at),
    database.prepare(
      `INSERT INTO exam_attempts
       (id, exam_id, student_id, started_at, deadline_at, submitted_at, status, score, total,
        violation_count, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 'Submitted', 8, 10, 0, ?, ?)`,
    ).bind(prefixedUlid("att"), examId, studentId, at, future, at, at, at),
  ]);
  const attempt = await database.prepare(
    "SELECT id FROM exam_attempts WHERE exam_id = ? AND student_id = ?",
  ).bind(examId, studentId).first<{ id: string }>();
  if (!attempt) throw new Error("Dashboard test attempt was not inserted");
  await database.prepare(
    `INSERT INTO results
     (id, exam_id, student_id, attempt_id, score, total, percentage, rank, percentile,
      label, published_at, created_at, updated_at)
     VALUES (?, ?, ?, ?, 8, 10, 80, 1, 0, 'Good', ?, ?, ?)`,
  ).bind(prefixedUlid("res"), examId, studentId, attempt.id, at, at, at).run();
}

function dateOffset(date: string, days: number): string {
  const value = new Date(`${date}T00:00:00.000Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

describe("B8 role-scoped dashboard API", () => {
  it("returns seeded dashboard numbers and limits the dashboard batch to fewer than 12 statements", async () => {
    await seedDashboard();
    const batchSpy = vi.spyOn(database, "batch");
    const response = await request("/api/v1/dashboard", actor("admin"));
    expect(response.status).toBe(200);
    const dashboard = await data<{
      activeStudents: number;
      activeTrainers: number;
      inProgressBatches: number;
      todayAttendance: { presentLate: number; markedRows: number; absentRows: number; rate: number };
      feesCollectedThisMonthPaise: number;
      totalOutstandingPaise: number;
      newAdmissions: number;
      upcomingExams: Array<{ title: string }>;
      selectedStudents: Array<{ studentId: string; studentName: string; post: string }>;
      attendanceTrend: Array<{ rate: number | null; markedRows: number }>;
    }>(response);
    expect(dashboard).toMatchObject({
      activeStudents: 2,
      activeTrainers: 1,
      inProgressBatches: 1,
      todayAttendance: { presentLate: 1, markedRows: 2, absentRows: 1, rate: 50 },
      feesCollectedThisMonthPaise: 250,
      totalOutstandingPaise: 750,
      newAdmissions: 1,
      upcomingExams: [expect.objectContaining({ title: "Dashboard exam" })],
    });
    expect(dashboard.selectedStudents).toEqual(expect.arrayContaining([
      expect.objectContaining({ studentId: getFixtures().users.student.studentId, post: "Forward" }),
      expect.objectContaining({ studentId: getFixtures().users.student.studentId, post: "Captain" }),
    ]));
    expect(dashboard.attendanceTrend).toHaveLength(7);
    expect(dashboard.attendanceTrend.some((item) => item.markedRows > 0)).toBe(true);
    const statementCount = batchSpy.mock.calls
      .reduce((count, [statements]) => count + statements.length, 0);
    expect(statementCount).toBeGreaterThan(0);
    expect(statementCount).toBeLessThan(12);
    batchSpy.mockRestore();
  });

  it("returns scoped teacher and student dashboard data from real records", async () => {
    await seedDashboard();
    await expectRoleMatrix(getFixtures().actors, {
      unauthenticated: 401, admin: 200, teacher: 200, student: 200,
    }, (who) => request("/api/v1/dashboard", who));

    const teacher = await data<{
      assignedBatches: Array<{ id: string }>;
      studentCount: number;
      todayTimetable: Array<{ title: string }>;
      recentAbsences: Array<{ status: string }>;
      upcomingExams: Array<{ title: string }>;
    }>(await request("/api/v1/dashboard", actor("teacher")));
    expect(teacher).toMatchObject({
      assignedBatches: [{ id: getFixtures().batchId }],
      studentCount: 2,
      todayTimetable: [{ title: "Morning run" }],
      recentAbsences: [{ status: "Absent" }],
      upcomingExams: [{ title: "Dashboard exam" }],
    });

    const student = await data<{
      attendance: { attended: number; markedRows: number; rate: number };
      trainingSessions: number;
      fees: { feeStatus: string; balancePaise: number };
      latestPublishedResult: { score: number; examTitle: string } | null;
      nextTimetableEntries: Array<{ title: string }>;
      upcomingExams: Array<{ title: string }>;
    }>(await request("/api/v1/dashboard", actor("student")));
    expect(student).toMatchObject({
      attendance: { attended: 2, markedRows: 2, rate: 100 },
      trainingSessions: 1,
      fees: { feeStatus: "Fee due", balancePaise: 750 },
      latestPublishedResult: { score: 8, examTitle: "Dashboard exam" },
      nextTimetableEntries: [{ title: "Morning run" }],
      upcomingExams: [{ title: "Dashboard exam" }],
    });
  });

  it("does not expose dashboard exams assigned only to another teacher's batch", async () => {
    await seedDashboard();
    const fixtures = getFixtures();
    const now = new Date().toISOString();
    const batchId = prefixedUlid("bat");
    const examId = prefixedUlid("exm");
    await database.batch([
      database.prepare(
        `INSERT INTO batches
         (id, name, course_id, trainer_id, schedule_text, created_at, updated_at)
         VALUES (?, 'Other teacher batch', ?, NULL, 'schedule', ?, ?)`,
      ).bind(batchId, fixtures.courseId, now, now),
      database.prepare(
        `INSERT INTO exams
         (id, title, subject, scheduled_at, duration_minutes, status, created_by, created_at, updated_at)
         VALUES (?, 'Other batch exam', 'Science', ?, 30, 'Scheduled', ?, ?, ?)`,
      ).bind(examId, new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(), fixtures.users.teacher.id, now, now),
      database.prepare("INSERT INTO exam_batches (exam_id, batch_id) VALUES (?, ?)").bind(examId, batchId),
    ]);

    const teacher = await data<{ upcomingExams: Array<{ title: string }> }>(
      await request("/api/v1/dashboard", actor("teacher")),
    );
    const student = await data<{ upcomingExams: Array<{ title: string }> }>(
      await request("/api/v1/dashboard", actor("student")),
    );
    expect(teacher.upcomingExams.map((exam) => exam.title)).toEqual(["Dashboard exam"]);
    expect(student.upcomingExams.map((exam) => exam.title)).toEqual(["Dashboard exam"]);
  });

  it("returns empty activity metrics and empty arrays when dashboard source tables have no data", async () => {
    const fixtures = getFixtures();
    const now = new Date().toISOString();
    await database.batch([
      database.prepare("UPDATE students SET status = 'Inactive', batch_id = NULL"),
      database.prepare("UPDATE batches SET status = 'Completed', archived_at = ?").bind(now),
      database.prepare("UPDATE trainers SET archived_at = ?").bind(now),
    ]);
    const admin = await data<{
      activeStudents: number; activeTrainers: number; inProgressBatches: number;
      todayAttendance: { rate: number | null; markedRows: number };
      feesCollectedThisMonthPaise: number; totalOutstandingPaise: number;
      newAdmissions: number; upcomingExams: unknown[]; attendanceTrend: Array<{ rate: number | null }>;
    }>(await request("/api/v1/dashboard", actor("admin")));
    expect(admin).toMatchObject({
      activeStudents: 0, activeTrainers: 0, inProgressBatches: 0,
      todayAttendance: { rate: null, markedRows: 0 },
      feesCollectedThisMonthPaise: 0, totalOutstandingPaise: 0, newAdmissions: 0,
      upcomingExams: [],
    });
    expect(admin.attendanceTrend.every((day) => day.rate === null)).toBe(true);

    const teacher = await data<{
      assignedBatches: unknown[]; studentCount: number; todayTimetable: unknown[];
      recentAbsences: unknown[]; upcomingExams: unknown[];
    }>(await request("/api/v1/dashboard", actor("teacher")));
    expect(teacher).toEqual({
      assignedBatches: [], studentCount: 0, todayTimetable: [],
      recentAbsences: [], upcomingExams: [],
    });
    const student = await data<{
      attendance: { rate: number | null; markedRows: number }; trainingSessions: number;
      fees: { feeStatus: string; balancePaise: number | null };
      latestPublishedResult: null; nextTimetableEntries: unknown[]; upcomingExams: unknown[];
    }>(await request("/api/v1/dashboard", actor("student")));
    expect(student).toMatchObject({
      attendance: { rate: null, markedRows: 0 },
      trainingSessions: 0,
      fees: { feeStatus: "No plan", balancePaise: null },
      latestPublishedResult: null,
      nextTimetableEntries: [],
      upcomingExams: [],
    });
  });
});
