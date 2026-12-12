import { z } from "zod";
import type { Context, Hono } from "hono";
import { istDateKey } from "../../../../shared/dates.js";
import { prefixedUlid } from "../../../../shared/ids.js";
import type { AppEnvironment, AuthenticatedUser } from "../bindings.js";
import { auditInsertStatement } from "../audit.js";
import { authenticatedUser, requireAuth, requireRole } from "../auth.js";
import { ApiError } from "../errors.js";

const idValue = z.string().trim().min(1).max(64);
const isoDate = z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => {
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
});
const attendanceStatus = z.enum(["Present", "Absent", "Late", "Leave"]);
const attendanceSessionType = z.enum(["academy", "ground"]);
const pageQuery = {
  page: z.coerce.number().int().min(1).max(1_000_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
};
const listQuerySchema = z.object({
  ...pageQuery,
  date: isoDate.optional(),
  from: isoDate.optional(),
  to: isoDate.optional(),
  batchId: idValue.optional(),
  studentId: idValue.optional(),
  status: attendanceStatus.optional(),
  sessionType: attendanceSessionType.optional(),
  sort: z.string().trim().max(64).optional(),
}).strict();
const rosterQuerySchema = z.object({
  sessionType: attendanceSessionType.default("academy"),
  courseId: idValue.optional(),
  batchId: idValue.optional(),
  date: isoDate,
}).strict().superRefine((value, context) => {
  if (value.sessionType === "academy" && !value.batchId) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["batchId"],
      message: "Batch ID is required for academy attendance",
    });
  }
});
const summaryQuerySchema = z.object({
  from: isoDate.optional(),
  to: isoDate.optional(),
  batchId: idValue.optional(),
  studentId: idValue.optional(),
  sessionType: attendanceSessionType.optional(),
  groupBy: z.enum(["student"]).optional(),
}).strict();
const batchSaveSchema = z.object({
  date: isoDate,
  sessionType: attendanceSessionType.default("academy"),
  batchId: idValue.nullable().optional(),
  records: z.array(z.object({
    studentId: idValue,
    status: attendanceStatus,
  }).strict()).min(1).max(200).superRefine((records, context) => {
    const ids = new Set<string>();
    records.forEach((record, index) => {
      if (ids.has(record.studentId)) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          path: [index, "studentId"],
          message: "Student IDs must be unique within a batch save",
        });
      }
      ids.add(record.studentId);
    });
  }),
}).strict().superRefine((value, context) => {
  if (value.sessionType === "academy" && !value.batchId) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["batchId"],
      message: "Batch ID is required for academy attendance",
    });
  }
});
const updateSchema = z.object({ status: attendanceStatus }).strict();

interface AttendanceRow extends Record<string, unknown> {
  id: string;
  studentId: string;
  studentName: string;
  batchId: string | null;
  batchName: string | null;
  sessionType: "academy" | "ground";
  date: string;
  status: "Present" | "Absent" | "Late" | "Leave";
  markedBy: string;
  markedAt: string;
  createdAt: string;
  updatedAt: string;
}

interface EligibleStudentRow {
  id: string;
  batchId: string | null;
}

interface AttendanceCounts {
  present: number;
  late: number;
  absent: number;
  leave: number;
  total: number;
  percentage: number | null;
}

const attendanceSelect = `a.id, a.student_id AS studentId, s.name AS studentName,
  a.batch_id AS batchId, b.name AS batchName, a.session_type AS sessionType, a.date, a.status,
  a.marked_by AS markedBy, a.marked_at AS markedAt,
  a.created_at AS createdAt, a.updated_at AS updatedAt`;
const attendanceFrom = `attendance AS a
  INNER JOIN students AS s ON s.id = a.student_id
  LEFT JOIN batches AS b ON b.id = a.batch_id`;

function requestIp(context: Context<AppEnvironment>): string | null {
  return context.req.header("cf-connecting-ip") ?? null;
}

async function parseBody<T extends z.ZodType>(
  context: Context<AppEnvironment>,
  schema: T,
): Promise<z.output<T>> {
  let body: unknown;
  try {
    body = await context.req.json();
  } catch (error) {
    if (error instanceof SyntaxError || error instanceof TypeError) {
      throw new ApiError("VALIDATION_ERROR", "Request body must be valid JSON");
    }
    throw error;
  }
  return schema.parse(body);
}

function validateDateRange(from?: string, to?: string): void {
  if (from && to && from > to) {
    throw new ApiError("VALIDATION_ERROR", "The from date must not be after the to date");
  }
}

function addDays(date: string, days: number): string {
  const value = new Date(`${date}T00:00:00.000Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

function validateMarkingDate(
  date: string,
  user: AuthenticatedUser,
  timeZone: string,
): void {
  const today = istDateKey(new Date(), timeZone);
  if (date > today) {
    throw new ApiError("VALIDATION_ERROR", "Attendance cannot be marked for a future date");
  }
  if (user.role === "teacher" && date < addDays(today, -7)) {
    throw new ApiError("FORBIDDEN", "Teachers may edit attendance only within the last 7 days");
  }
}

function scopeForAttendance(user: AuthenticatedUser): { sql: string; bindings: string[] } {
  if (user.role === "admin") return { sql: "1 = 1", bindings: [] };
  if (user.role === "teacher") {
    return user.trainerId
      ? {
        sql: `a.batch_id IN (
          SELECT id FROM batches WHERE trainer_id = ? AND archived_at IS NULL
        )`,
        bindings: [user.trainerId],
      }
      : { sql: "0 = 1", bindings: [] };
  }
  return user.studentId
    ? { sql: "a.student_id = ?", bindings: [user.studentId] }
    : { sql: "0 = 1", bindings: [] };
}

function parseSort(value?: string): string {
  if (!value) return "a.date DESC, a.marked_at DESC";
  const match = /^([a-zA-Z]+):(asc|desc)$/i.exec(value);
  if (!match) throw new ApiError("VALIDATION_ERROR", "Sort must use field:asc or field:desc");
  const columns: Record<string, string> = {
    date: "a.date",
    studentName: "s.name",
    batchName: "b.name",
    status: "a.status",
    markedAt: "a.marked_at",
    createdAt: "a.created_at",
  };
  const column = columns[match[1]!];
  if (!column) throw new ApiError("VALIDATION_ERROR", "Sort field is not allowed");
  return `${column} ${match[2]!.toUpperCase()}, a.id ASC`;
}

async function assertBatchAccess(
  database: D1Database,
  user: AuthenticatedUser,
  batchId: string,
  includeArchived = false,
): Promise<void> {
  const batch = user.role === "teacher"
    ? await database.prepare(
      `SELECT id FROM batches
       WHERE id = ? AND trainer_id = ? AND archived_at IS NULL`,
    ).bind(batchId, user.trainerId).first<{ id: string }>()
    : await database.prepare(
      `SELECT id FROM batches WHERE id = ?${includeArchived ? "" : " AND archived_at IS NULL"}`,
    ).bind(batchId).first<{ id: string }>();
  if (!batch) throw new ApiError("NOT_FOUND", "Batch not found");
}

async function listAttendance(context: Context<AppEnvironment>): Promise<Response> {
  const query = listQuerySchema.parse(context.req.query());
  validateDateRange(query.from, query.to);
  const user = authenticatedUser(context);
  const predicates = [scopeForAttendance(user).sql];
  const bindings: (string | number)[] = [...scopeForAttendance(user).bindings];
  if (query.date) {
    predicates.push("a.date = ?");
    bindings.push(query.date);
  }
  if (query.from) {
    predicates.push("a.date >= ?");
    bindings.push(query.from);
  }
  if (query.to) {
    predicates.push("a.date <= ?");
    bindings.push(query.to);
  }
  if (query.sessionType) {
    predicates.push("a.session_type = ?");
    bindings.push(query.sessionType);
  }
  if (query.batchId) {
    predicates.push("a.batch_id = ?");
    bindings.push(query.batchId);
  }
  if (query.studentId) {
    predicates.push("a.student_id = ?");
    bindings.push(query.studentId);
  }
  if (query.status) {
    predicates.push("a.status = ?");
    bindings.push(query.status);
  }
  if (query.sessionType) {
    predicates.push("a.session_type = ?");
    bindings.push(query.sessionType);
  }
  const where = predicates.join(" AND ");
  const offset = (query.page - 1) * query.pageSize;
  const [count, records] = await Promise.all([
    context.env.DB.prepare(
      `SELECT COUNT(*) AS total FROM attendance AS a WHERE ${where}`,
    ).bind(...bindings).first<{ total: number }>(),
    context.env.DB.prepare(
      `SELECT ${attendanceSelect} FROM ${attendanceFrom}
       WHERE ${where} ORDER BY ${parseSort(query.sort)} LIMIT ? OFFSET ?`,
    ).bind(...bindings, query.pageSize, offset).all<AttendanceRow>(),
  ]);
  if (!count || !records.results) throw new Error("Attendance list query returned incomplete results");
  return context.json({
    data: records.results,
    meta: { total: count.total, page: query.page, pageSize: query.pageSize },
  });
}

async function readAttendance(context: Context<AppEnvironment>): Promise<Response> {
  const id = idValue.parse(context.req.param("id"));
  const scope = scopeForAttendance(authenticatedUser(context));
  const record = await context.env.DB.prepare(
    `SELECT ${attendanceSelect} FROM ${attendanceFrom}
     WHERE a.id = ? AND ${scope.sql} LIMIT 1`,
  ).bind(id, ...scope.bindings).first<AttendanceRow>();
  if (!record) throw new ApiError("NOT_FOUND", "Attendance record not found");
  return context.json({ data: record });
}

async function getRoster(context: Context<AppEnvironment>): Promise<Response> {
  const query = rosterQuerySchema.parse(context.req.query());
  const user = authenticatedUser(context);
  if (query.sessionType === "academy") {
    const batchId = query.batchId!;
    await assertBatchAccess(context.env.DB, user, batchId);
    const courseFilter = query.courseId ? " AND s.course_id = ?" : "";
    const bindings: string[] = [query.date, batchId, ...(query.courseId ? [query.courseId] : [])];
    const records = await context.env.DB.prepare(
      `SELECT s.id AS studentId, s.prn, s.name, s.course_id AS courseId, c.name AS courseName,
         s.batch_id AS batchId, b.name AS batchName,
         a.id AS attendanceId, a.status AS attendanceStatus
       FROM students AS s
       LEFT JOIN courses AS c ON c.id = s.course_id
       LEFT JOIN batches AS b ON b.id = s.batch_id
       LEFT JOIN attendance AS a
         ON a.student_id = s.id AND a.date = ? AND a.session_type = 'academy'
       WHERE s.batch_id = ?${courseFilter} AND s.status = 'Active' AND s.archived_at IS NULL
       ORDER BY s.name COLLATE NOCASE, s.id`,
    ).bind(...bindings).all<Record<string, unknown>>();
    if (!records.results) throw new Error("Attendance roster query returned no result");
    return context.json({ data: records.results });
  }

  const scopeFilter = user.role === "teacher"
    ? (user.trainerId
      ? " AND s.batch_id IN (SELECT id FROM batches WHERE trainer_id = ? AND archived_at IS NULL)"
      : " AND 0 = 1")
    : "";
  const bindings: string[] = [
    query.date,
    ...(user.role === "teacher" && user.trainerId ? [user.trainerId] : []),
  ];
  const records = await context.env.DB.prepare(
    `SELECT s.id AS studentId, s.prn, s.name, s.course_id AS courseId, c.name AS courseName,
       s.batch_id AS batchId, b.name AS batchName,
       a.id AS attendanceId, a.status AS attendanceStatus
     FROM students AS s
     LEFT JOIN courses AS c ON c.id = s.course_id
     LEFT JOIN batches AS b ON b.id = s.batch_id
     LEFT JOIN attendance AS a
       ON a.student_id = s.id AND a.date = ? AND a.session_type = 'ground'
     WHERE s.status = 'Active' AND s.archived_at IS NULL${scopeFilter}
     ORDER BY s.name COLLATE NOCASE, s.id`,
  ).bind(...bindings).all<Record<string, unknown>>();
  if (!records.results) throw new Error("Attendance roster query returned no result");
  return context.json({ data: records.results });
}

async function saveBatchAttendance(context: Context<AppEnvironment>): Promise<Response> {
  const values = await parseBody(context, batchSaveSchema);
  const user = authenticatedUser(context);
  validateMarkingDate(values.date, user, context.env.TIMEZONE);
  if (values.sessionType === "academy") {
    await assertBatchAccess(context.env.DB, user, values.batchId!);
  }

  const rawRecords = values.records.map((record) => ({
    id: prefixedUlid("att"),
    studentId: record.studentId,
    status: record.status,
  }));
  const selectedIds = JSON.stringify(rawRecords.map((record) => record.studentId));
  const eligible = values.sessionType === "academy"
    ? await context.env.DB.prepare(
      `SELECT s.id, s.batch_id AS batchId FROM students AS s
       WHERE s.batch_id = ? AND s.status = 'Active' AND s.archived_at IS NULL
         AND s.id IN (SELECT value FROM json_each(?))`,
    ).bind(values.batchId!, selectedIds).all<EligibleStudentRow>()
    : await context.env.DB.prepare(
      `SELECT s.id, s.batch_id AS batchId FROM students AS s
       WHERE s.status = 'Active' AND s.archived_at IS NULL
         ${user.role === "teacher"
        ? (user.trainerId
          ? "AND s.batch_id IN (SELECT id FROM batches WHERE trainer_id = ? AND archived_at IS NULL)"
          : "AND 0 = 1")
        : ""}
         AND s.id IN (SELECT value FROM json_each(?))`,
    ).bind(
      ...(user.role === "teacher" && user.trainerId ? [user.trainerId] : []),
      selectedIds,
    ).all<EligibleStudentRow>();
  if (!eligible.results) throw new Error("Attendance eligibility query returned no result");
  if (eligible.results.length !== rawRecords.length) {
    throw new ApiError(
      "VALIDATION_ERROR",
      values.sessionType === "academy"
        ? "Every student must be active in the selected batch"
        : "Every student must be active",
    );
  }
  const batchByStudent = new Map(eligible.results.map((row) => [row.id, row.batchId ?? null]));
  const records = rawRecords.map((record) => ({
    ...record,
    batchId: values.sessionType === "academy" ? values.batchId! : (batchByStudent.get(record.studentId) ?? null),
  }));

  const at = new Date().toISOString();
  const actor = authenticatedUser(context);
  const serializedRecords = JSON.stringify(records);
  const auditEntityId = values.sessionType === "academy" ? values.batchId! : "ground";
  const result = await context.env.DB.batch([
    context.env.DB.prepare(
      `INSERT INTO attendance
       (id, student_id, batch_id, session_type, date, status, marked_by, marked_at, created_at, updated_at)
       SELECT json_extract(item.value, '$.id'),
         json_extract(item.value, '$.studentId'),
         json_extract(item.value, '$.batchId'),
         ?, ?, json_extract(item.value, '$.status'),
         ?, ?, ?, ?
       FROM json_each(?) AS item
       WHERE 1
       ON CONFLICT(student_id, date, session_type) DO UPDATE SET
         batch_id = excluded.batch_id,
         status = excluded.status,
         marked_by = excluded.marked_by,
         marked_at = excluded.marked_at,
         updated_at = excluded.updated_at`,
    ).bind(
      values.sessionType, values.date, actor.id, at, at, at,
      serializedRecords,
    ),
    values.sessionType === "academy"
      ? context.env.DB.prepare(
        `INSERT INTO audit_log
         (id, actor_user_id, action, entity, entity_id, details, ip, at, created_at, updated_at)
         VALUES (?, ?, 'attendance_saved', 'attendance', ?, json_object(
           'batchId', ?, 'date', ?, 'count', ?, 'existingRowsChanged',
           CASE WHEN EXISTS (
               SELECT 1 FROM json_each(?) AS item
               INNER JOIN attendance AS saved
                 ON saved.student_id = json_extract(item.value, '$.studentId')
                AND saved.date = ?
                AND saved.session_type = 'academy'
               WHERE saved.id != json_extract(item.value, '$.id')
             ) THEN json('true') ELSE json('false') END
         ), ?, ?, ?, ?)`,
      ).bind(
        prefixedUlid("aud"), actor.id, auditEntityId,
        values.batchId!, values.date, records.length, serializedRecords, values.date,
        requestIp(context), at, at, at,
      )
      : context.env.DB.prepare(
        `INSERT INTO audit_log
         (id, actor_user_id, action, entity, entity_id, details, ip, at, created_at, updated_at)
         VALUES (?, ?, 'attendance_saved', 'attendance', ?, json_object(
           'sessionType', ?, 'batchId', ?, 'date', ?, 'count', ?, 'existingRowsChanged',
           CASE WHEN EXISTS (
               SELECT 1 FROM json_each(?) AS item
               INNER JOIN attendance AS saved
                 ON saved.student_id = json_extract(item.value, '$.studentId')
                AND saved.date = ?
                AND saved.session_type = ?
               WHERE saved.id != json_extract(item.value, '$.id')
             ) THEN json('true') ELSE json('false') END
         ), ?, ?, ?, ?)`,
      ).bind(
        prefixedUlid("aud"), actor.id, auditEntityId,
        values.sessionType, values.batchId ?? null, values.date, records.length,
        serializedRecords, values.date, values.sessionType,
        requestIp(context), at, at, at,
      ),
  ]);
  if (result[0]?.meta.changes !== records.length) {
    throw new Error("Batch attendance save did not persist every record");
  }
  return context.json({
    data: { sessionType: values.sessionType, batchId: values.batchId ?? null, date: values.date, count: records.length },
  });
}

async function assertStudentSummaryAccess(
  database: D1Database,
  user: AuthenticatedUser,
  studentId: string,
): Promise<void> {
  if (user.role === "student") {
    if (user.studentId !== studentId) throw new ApiError("NOT_FOUND", "Student not found");
    return;
  }
  if (user.role === "admin") {
    const student = await database.prepare("SELECT id FROM students WHERE id = ?")
      .bind(studentId).first<{ id: string }>();
    if (!student) throw new ApiError("NOT_FOUND", "Student not found");
    return;
  }
  const student = user.trainerId
    ? await database.prepare(
      `SELECT s.id FROM students AS s
       WHERE s.id = ? AND (
         s.batch_id IN (SELECT id FROM batches WHERE trainer_id = ? AND archived_at IS NULL)
         OR EXISTS (
           SELECT 1 FROM attendance AS a
           INNER JOIN batches AS b ON b.id = a.batch_id
           WHERE a.student_id = s.id AND b.trainer_id = ? AND b.archived_at IS NULL
         )
       )`,
    ).bind(studentId, user.trainerId, user.trainerId).first<{ id: string }>()
    : null;
  if (!student) throw new ApiError("NOT_FOUND", "Student not found");
}

async function assertStudentBatchAccess(
  database: D1Database,
  user: AuthenticatedUser,
  batchId: string,
): Promise<void> {
  if (user.role === "admin") {
    await assertBatchAccess(database, user, batchId);
    return;
  }
  if (user.role === "teacher") {
    await assertBatchAccess(database, user, batchId);
    return;
  }
  const student = user.studentId
    ? await database.prepare(
      `SELECT s.id FROM students AS s
       WHERE s.id = ? AND (
         s.batch_id = ? OR EXISTS (
           SELECT 1 FROM attendance AS a
           WHERE a.student_id = s.id AND a.batch_id = ?
         )
       )`,
    ).bind(user.studentId, batchId, batchId).first<{ id: string }>()
    : null;
  if (!student) throw new ApiError("NOT_FOUND", "Batch not found");
}

function countsFromRow(row: Record<string, unknown>): AttendanceCounts {
  const counts = {
    present: Number(row.present ?? 0),
    late: Number(row.late ?? 0),
    absent: Number(row.absent ?? 0),
    leave: Number(row.leave ?? 0),
    total: Number(row.total ?? 0),
  };
  return {
    ...counts,
    percentage: counts.total === 0
      ? null
      : Math.round(((counts.present + counts.late) / counts.total) * 100),
  };
}

async function attendanceSummary(context: Context<AppEnvironment>): Promise<Response> {
  const query = summaryQuerySchema.parse(context.req.query());
  validateDateRange(query.from, query.to);
  const user = authenticatedUser(context);
  if (user.role === "student") {
    if (!user.studentId) throw new ApiError("NOT_FOUND", "Student not found");
    if (query.studentId && query.studentId !== user.studentId) {
      throw new ApiError("NOT_FOUND", "Student not found");
    }
  }
  if (query.batchId) {
    if (user.role === "admin") {
      await assertBatchAccess(context.env.DB, user, query.batchId, true);
    } else {
      await assertStudentBatchAccess(context.env.DB, user, query.batchId);
    }
  }
  if (query.studentId) {
    await assertStudentSummaryAccess(context.env.DB, user, query.studentId);
  }

  const scope = scopeForAttendance(user);
  const predicates = [scope.sql];
  const bindings: string[] = [...scope.bindings];
  const studentId = user.role === "student" ? user.studentId : query.studentId;
  if (studentId) {
    predicates.push("a.student_id = ?");
    bindings.push(studentId);
  }
  if (query.batchId) {
    predicates.push("a.batch_id = ?");
    bindings.push(query.batchId);
  }
  if (query.from) {
    predicates.push("a.date >= ?");
    bindings.push(query.from);
  }
  if (query.to) {
    predicates.push("a.date <= ?");
    bindings.push(query.to);
  }
  if (query.sessionType) {
    predicates.push("a.session_type = ?");
    bindings.push(query.sessionType);
  }
  const where = predicates.join(" AND ");
  const aggregate = `COUNT(*) AS total,
    SUM(CASE WHEN a.status = 'Present' THEN 1 ELSE 0 END) AS present,
    SUM(CASE WHEN a.status = 'Late' THEN 1 ELSE 0 END) AS late,
    SUM(CASE WHEN a.status = 'Absent' THEN 1 ELSE 0 END) AS absent,
    SUM(CASE WHEN a.status = 'Leave' THEN 1 ELSE 0 END) AS leave`;
  if (query.groupBy === "student") {
    const records = await context.env.DB.prepare(
      `SELECT a.student_id AS studentId, s.name AS studentName, ${aggregate}
       FROM attendance AS a INNER JOIN students AS s ON s.id = a.student_id
       WHERE ${where} GROUP BY a.student_id, s.name ORDER BY s.name COLLATE NOCASE`,
    ).bind(...bindings).all<Record<string, unknown>>();
    if (!records.results) throw new Error("Attendance summary query returned no result");
    return context.json({
      data: records.results.map((row) => ({
        studentId: row.studentId,
        studentName: row.studentName,
        ...countsFromRow(row),
      })),
    });
  }
  const row = await context.env.DB.prepare(
    `SELECT ${aggregate} FROM attendance AS a WHERE ${where}`,
  ).bind(...bindings).first<Record<string, unknown>>();
  if (!row) throw new Error("Attendance summary query returned no result");
  return context.json({ data: countsFromRow(row) });
}

async function updateAttendance(context: Context<AppEnvironment>): Promise<Response> {
  const id = idValue.parse(context.req.param("id"));
  const values = await parseBody(context, updateSchema);
  const actor = authenticatedUser(context);
  const scope = scopeForAttendance(actor);
  const existing = await context.env.DB.prepare(
    `SELECT a.id, a.date FROM attendance AS a WHERE a.id = ? AND ${scope.sql} LIMIT 1`,
  ).bind(id, ...scope.bindings).first<{ id: string; date: string }>();
  if (!existing) throw new ApiError("NOT_FOUND", "Attendance record not found");
  validateMarkingDate(existing.date, actor, context.env.TIMEZONE);
  const at = new Date().toISOString();
  const result = await context.env.DB.batch([
    context.env.DB.prepare(
      `UPDATE attendance SET status = ?, marked_by = ?, marked_at = ?, updated_at = ?
       WHERE id = ?`,
    ).bind(values.status, actor.id, at, at, id),
    auditInsertStatement(context.env.DB, {
      actorUserId: actor.id,
      action: "attendance_updated",
      entity: "attendance",
      entityId: id,
      details: { changed_fields: ["status"] },
      ip: requestIp(context),
      at,
    }),
  ]);
  if (result[0]?.meta.changes !== 1) throw new ApiError("NOT_FOUND", "Attendance record not found");
  const record = await context.env.DB.prepare(
    `SELECT ${attendanceSelect} FROM ${attendanceFrom} WHERE a.id = ?`,
  ).bind(id).first<AttendanceRow>();
  if (!record) throw new Error("Updated attendance record could not be loaded");
  return context.json({ data: record });
}

async function deleteAttendance(context: Context<AppEnvironment>): Promise<Response> {
  const id = idValue.parse(context.req.param("id"));
  const existing = await context.env.DB.prepare("SELECT id FROM attendance WHERE id = ?")
    .bind(id).first<{ id: string }>();
  if (!existing) throw new ApiError("NOT_FOUND", "Attendance record not found");
  const actor = authenticatedUser(context);
  const at = new Date().toISOString();
  const result = await context.env.DB.batch([
    context.env.DB.prepare("DELETE FROM attendance WHERE id = ?").bind(id),
    auditInsertStatement(context.env.DB, {
      actorUserId: actor.id,
      action: "attendance_deleted",
      entity: "attendance",
      entityId: id,
      ip: requestIp(context),
      at,
    }),
  ]);
  if (result[0]?.meta.changes !== 1) throw new ApiError("NOT_FOUND", "Attendance record not found");
  return context.body(null, 204);
}

export function registerAttendanceRoutes(app: Hono<AppEnvironment>): void {
  const signedIn = requireAuth;
  const managers = requireRole("admin", "teacher");
  app.get("/api/v1/attendance", signedIn, listAttendance);
  app.get("/api/v1/attendance/roster", managers, getRoster);
  app.post("/api/v1/attendance/batch-save", managers, saveBatchAttendance);
  app.get("/api/v1/attendance/summary", signedIn, attendanceSummary);
  app.get("/api/v1/attendance/:id", signedIn, readAttendance);
  app.put("/api/v1/attendance/:id", managers, updateAttendance);
  app.delete("/api/v1/attendance/:id", requireRole("admin"), deleteAttendance);
}
