import type { Context, Hono } from "hono";
import { istDateKey } from "../../../../shared/dates.js";
import type { AppEnvironment, AuthenticatedUser } from "../bindings.js";
import { authenticatedUser, requireAuth } from "../auth.js";

function addDays(date: string, days: number): string {
  const value = new Date(`${date}T00:00:00.000Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

function isoWeekday(date: string, timezone: string): string {
  return new Intl.DateTimeFormat("en-US", { weekday: "long", timeZone: timezone })
    .format(new Date(`${date}T12:00:00.000Z`));
}

async function adminDashboard(context: Context<AppEnvironment>) {
  const db = context.env.DB;
  const timezone = context.env.TIMEZONE;
  const today = istDateKey(new Date(), timezone);
  const weekStart = addDays(today, -6);
  const monthStart = `${today.slice(0, 7)}-01`;
  const upcomingEnd = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
  const [counts, attendance, fees, outstanding, admissions, exams, trend, selections] = await db.batch([
    db.prepare(
      `SELECT
        (SELECT COUNT(*) FROM students WHERE status = 'Active' AND archived_at IS NULL) AS activeStudents,
        (SELECT COUNT(*) FROM trainers WHERE status = 'On duty' AND archived_at IS NULL) AS activeTrainers,
        (SELECT COUNT(*) FROM batches WHERE status = 'In progress' AND archived_at IS NULL) AS inProgressBatches`,
    ),
    db.prepare(
      `SELECT
        SUM(CASE WHEN status IN ('Present', 'Late') THEN 1 ELSE 0 END) AS presentLate,
        COUNT(*) AS markedRows,
        SUM(CASE WHEN status = 'Absent' THEN 1 ELSE 0 END) AS absentRows
       FROM attendance WHERE date = ?`,
    ).bind(today),
    db.prepare(
      `SELECT COALESCE(SUM(amount_paise), 0) AS totalPaise
       FROM payments WHERE status = 'Paid' AND paid_on >= ? AND paid_on <= ?`,
    ).bind(monthStart, today),
    db.prepare(
      `SELECT COALESCE(SUM(MAX(fp.total_paise - COALESCE(paid.totalPaise, 0), 0)), 0) AS totalPaise
       FROM fee_plans AS fp
       LEFT JOIN (
         SELECT student_id, SUM(amount_paise) AS totalPaise
         FROM payments WHERE status = 'Paid' GROUP BY student_id
       ) AS paid ON paid.student_id = fp.student_id`,
    ),
    db.prepare("SELECT COUNT(*) AS total FROM admissions WHERE status = 'New'"),
    db.prepare(
      `SELECT e.id, e.title, e.subject, e.scheduled_at AS scheduledAt,
        e.duration_minutes AS durationMinutes
       FROM exams AS e
       WHERE e.archived_at IS NULL AND e.status = 'Scheduled'
         AND e.scheduled_at >= ? AND e.scheduled_at <= ?
       ORDER BY e.scheduled_at, e.id LIMIT 10`,
    ).bind(new Date().toISOString(), upcomingEnd),
    db.prepare(
      `SELECT date, SUM(CASE WHEN status IN ('Present', 'Late') THEN 1 ELSE 0 END) AS presentLate,
        COUNT(*) AS markedRows
       FROM attendance WHERE date >= ? AND date <= ?
       GROUP BY date ORDER BY date`,
    ).bind(weekStart, today),
    db.prepare(
      `SELECT selection.id, selection.student_id AS studentId, student.name AS studentName,
        student.photo_file_id AS photoFileId, selection.post
       FROM student_selections AS selection
       INNER JOIN students AS student ON student.id = selection.student_id
       ORDER BY selection.created_at DESC, selection.id`,
    ),
  ]);
  const countsRow = counts.results?.[0] as {
    activeStudents: number; activeTrainers: number; inProgressBatches: number;
  } | undefined;
  const attendanceRow = attendance.results?.[0] as {
    presentLate: number | null; markedRows: number; absentRows: number | null;
  } | undefined;
  const feeRow = fees.results?.[0] as { totalPaise: number } | undefined;
  const outstandingRow = outstanding.results?.[0] as { totalPaise: number } | undefined;
  const admissionRow = admissions.results?.[0] as { total: number } | undefined;
  const trendRows = (trend.results ?? []) as Array<{
    date: string; presentLate: number; markedRows: number;
  }>;
  if (!countsRow || !attendanceRow || !feeRow || !outstandingRow || !admissionRow
    || !exams.results || !selections.results) {
    throw new Error("Admin dashboard query returned incomplete results");
  }
  const trendByDate = new Map(trendRows.map((row) => [row.date, row]));
  const attendanceTrend = Array.from({ length: 7 }, (_, index) => {
    const date = addDays(weekStart, index);
    const record = trendByDate.get(date);
    return {
      date,
      rate: record?.markedRows ? Math.round((record.presentLate / record.markedRows) * 100) : null,
      markedRows: record?.markedRows ?? 0,
    };
  });
  const presentLate = attendanceRow.presentLate ?? 0;
  return {
    activeStudents: countsRow.activeStudents,
    activeTrainers: countsRow.activeTrainers,
    inProgressBatches: countsRow.inProgressBatches,
    todayAttendance: {
      presentLate,
      markedRows: attendanceRow.markedRows,
      absentRows: attendanceRow.absentRows ?? 0,
      rate: attendanceRow.markedRows
        ? Math.round((presentLate / attendanceRow.markedRows) * 100)
        : null,
    },
    feesCollectedThisMonthPaise: feeRow.totalPaise,
    totalOutstandingPaise: outstandingRow.totalPaise,
    newAdmissions: admissionRow.total,
    upcomingExams: exams.results,
    selectedStudents: selections.results,
    attendanceTrend,
  };
}

async function teacherDashboard(context: Context<AppEnvironment>, user: AuthenticatedUser) {
  const db = context.env.DB;
  const today = istDateKey(new Date(), context.env.TIMEZONE);
  const weekday = isoWeekday(today, context.env.TIMEZONE);
  const weekStart = addDays(today, -6);
  const upcomingEnd = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
  const trainerId = user.trainerId ?? "";
  const [batches, students, timetable, absences, exams] = await db.batch([
    db.prepare(
      `SELECT id, name, schedule_text AS scheduleText
       FROM batches WHERE trainer_id = ? AND archived_at IS NULL
       ORDER BY name COLLATE NOCASE`,
    ).bind(trainerId),
    db.prepare(
      `SELECT COUNT(*) AS total FROM students
       WHERE status = 'Active' AND archived_at IS NULL
         AND batch_id IN (SELECT id FROM batches WHERE trainer_id = ? AND archived_at IS NULL)`,
    ).bind(trainerId),
    db.prepare(
      `SELECT t.id, t.title, t.activity_type AS activityType, t.start_time AS startTime,
        t.end_time AS endTime, t.location, b.id AS batchId, b.name AS batchName
       FROM timetable_entries AS t
       INNER JOIN batches AS b ON b.id = t.batch_id
       WHERE t.status = 'Scheduled' AND t.day_of_week = ? AND b.trainer_id = ?
         AND b.archived_at IS NULL
       ORDER BY t.start_time, t.id`,
    ).bind(weekday, trainerId),
    db.prepare(
      `SELECT a.id, a.student_id AS studentId, s.name AS studentName,
        a.batch_id AS batchId, b.name AS batchName, a.date, a.status
       FROM attendance AS a
       INNER JOIN students AS s ON s.id = a.student_id
       INNER JOIN batches AS b ON b.id = a.batch_id
       WHERE a.status = 'Absent' AND a.date >= ? AND a.date <= ?
         AND b.trainer_id = ? AND b.archived_at IS NULL
       ORDER BY a.date DESC, a.id LIMIT 10`,
    ).bind(weekStart, today, trainerId),
    db.prepare(
      `SELECT e.id, e.title, e.subject, e.scheduled_at AS scheduledAt,
        e.duration_minutes AS durationMinutes
       FROM exams AS e
       WHERE e.created_by = ? AND e.archived_at IS NULL AND e.status = 'Scheduled'
         AND e.scheduled_at >= ? AND e.scheduled_at <= ?
         AND EXISTS (
           SELECT 1 FROM exam_batches AS eb
           INNER JOIN batches AS b ON b.id = eb.batch_id
           WHERE eb.exam_id = e.id AND b.trainer_id = ? AND b.archived_at IS NULL
         )
       ORDER BY e.scheduled_at, e.id LIMIT 10`,
    ).bind(user.id, new Date().toISOString(), upcomingEnd, trainerId),
  ]);
  const studentCount = students.results?.[0] as { total: number } | undefined;
  if (!batches.results || !studentCount || !timetable.results || !absences.results || !exams.results) {
    throw new Error("Teacher dashboard query returned incomplete results");
  }
  return {
    assignedBatches: batches.results,
    studentCount: studentCount.total,
    todayTimetable: timetable.results,
    recentAbsences: absences.results,
    upcomingExams: exams.results,
  };
}

async function studentDashboard(context: Context<AppEnvironment>, user: AuthenticatedUser) {
  const db = context.env.DB;
  const studentId = user.studentId ?? "";
  const today = istDateKey(new Date(), context.env.TIMEZONE);
  const weekday = isoWeekday(today, context.env.TIMEZONE);
  const upcomingEnd = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
  const [attendance, training, fees, result, timetable, exams] = await db.batch([
    db.prepare(
      `SELECT SUM(CASE WHEN status IN ('Present', 'Late') THEN 1 ELSE 0 END) AS attended,
        COUNT(*) AS markedRows FROM attendance WHERE student_id = ?`,
    ).bind(studentId),
    db.prepare("SELECT COUNT(*) AS total FROM ground_logs WHERE student_id = ?").bind(studentId),
    db.prepare(
      `SELECT fp.total_paise AS totalPaise, COALESCE(paid.totalPaise, 0) AS paidPaise
       FROM fee_plans AS fp
       LEFT JOIN (
         SELECT student_id, SUM(amount_paise) AS totalPaise
         FROM payments WHERE status = 'Paid' GROUP BY student_id
       ) AS paid ON paid.student_id = fp.student_id
       WHERE fp.student_id = ?`,
    ).bind(studentId),
    db.prepare(
      `SELECT r.id, r.exam_id AS examId, e.title AS examTitle, e.subject,
        r.score, r.total, r.percentage, r.label, r.published_at AS publishedAt
       FROM results AS r
       INNER JOIN exams AS e ON e.id = r.exam_id
       WHERE r.student_id = ? AND r.published_at IS NOT NULL
       ORDER BY r.published_at DESC, r.id DESC LIMIT 1`,
    ).bind(studentId),
    db.prepare(
      `SELECT t.id, t.title, t.activity_type AS activityType, t.day_of_week AS dayOfWeek,
        t.start_time AS startTime, t.end_time AS endTime, t.location,
        b.id AS batchId, b.name AS batchName
       FROM timetable_entries AS t
       INNER JOIN batches AS b ON b.id = t.batch_id
       INNER JOIN students AS s ON s.batch_id = b.id
       WHERE s.id = ? AND s.status = 'Active' AND s.archived_at IS NULL
         AND t.status = 'Scheduled'
       ORDER BY ((CASE t.day_of_week
         WHEN 'Monday' THEN 1 WHEN 'Tuesday' THEN 2 WHEN 'Wednesday' THEN 3
         WHEN 'Thursday' THEN 4 WHEN 'Friday' THEN 5 WHEN 'Saturday' THEN 6 ELSE 7 END)
         - (CASE ? WHEN 'Monday' THEN 1 WHEN 'Tuesday' THEN 2 WHEN 'Wednesday' THEN 3
         WHEN 'Thursday' THEN 4 WHEN 'Friday' THEN 5 WHEN 'Saturday' THEN 6 ELSE 7 END) + 7) % 7,
         t.start_time LIMIT 10`,
    ).bind(studentId, weekday),
    db.prepare(
      `SELECT e.id, e.title, e.subject, e.scheduled_at AS scheduledAt,
        e.duration_minutes AS durationMinutes
       FROM exams AS e
       INNER JOIN exam_batches AS eb ON eb.exam_id = e.id
       INNER JOIN students AS s ON s.batch_id = eb.batch_id
       WHERE s.id = ? AND s.status = 'Active' AND s.archived_at IS NULL
         AND e.archived_at IS NULL AND e.status = 'Scheduled'
         AND e.scheduled_at >= ? AND e.scheduled_at <= ?
       ORDER BY e.scheduled_at, e.id LIMIT 10`,
    ).bind(studentId, new Date().toISOString(), upcomingEnd),
  ]);
  const attendanceRow = attendance.results?.[0] as {
    attended: number | null; markedRows: number;
  } | undefined;
  const trainingRow = training.results?.[0] as { total: number } | undefined;
  const feeRow = fees.results?.[0] as { totalPaise: number; paidPaise: number } | undefined;
  const resultRow = result.results?.[0] ?? null;
  if (!attendanceRow || !trainingRow || !timetable.results || !exams.results) {
    throw new Error("Student dashboard query returned incomplete results");
  }
  const balancePaise = feeRow ? Math.max(0, feeRow.totalPaise - feeRow.paidPaise) : null;
  return {
    attendance: {
      attended: attendanceRow.attended ?? 0,
      markedRows: attendanceRow.markedRows,
      rate: attendanceRow.markedRows
        ? Math.round(((attendanceRow.attended ?? 0) / attendanceRow.markedRows) * 100)
        : null,
    },
    trainingSessions: trainingRow.total,
    fees: {
      feeStatus: feeRow ? balancePaise === 0 ? "Paid up" : "Fee due" : "No plan",
      balancePaise,
    },
    latestPublishedResult: resultRow,
    nextTimetableEntries: timetable.results,
    upcomingExams: exams.results,
  };
}

async function getDashboard(context: Context<AppEnvironment>): Promise<Response> {
  const user = authenticatedUser(context);
  const data = user.role === "admin"
    ? await adminDashboard(context)
    : user.role === "teacher"
      ? await teacherDashboard(context, user)
      : await studentDashboard(context, user);
  return context.json({ data });
}

export function registerDashboardRoutes(app: Hono<AppEnvironment>): void {
  app.get("/api/v1/dashboard", requireAuth, getDashboard);
}
