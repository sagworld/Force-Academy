import { z } from "zod";
import type { Context, Hono } from "hono";
import { prefixedUlid } from "../../../../shared/ids.js";
import type { AppEnvironment } from "../bindings.js";
import { auditInsertStatement } from "../audit.js";
import { authenticatedUser, requireRole } from "../auth.js";
import { ApiError } from "../errors.js";
import { createUserWithTempPassword } from "../users.js";

const idValue = z.string().trim().min(1).max(64);
const optionalText = (max: number) => z.string().trim().max(max).nullable().optional();
const nonEmptyText = (max: number) => z.string().trim().min(1).max(max);
const isoDate = z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => {
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
});
const status = z.enum(["New", "Reviewing", "Not Approved"]);
const admissionFields = {
  name: nonEmptyText(120),
  phone: nonEmptyText(40),
  email: z.string().trim().max(254).email().nullable().optional(),
  parentPhone: optionalText(40),
  courseId: idValue.nullable().optional(),
  batchId: idValue.nullable().optional(),
  courseFeePaise: z.number().int().min(0).nullable().optional(),
  appliedOn: isoDate,
};
const createSchema = z.object({
  ...admissionFields,
  status: status.optional(),
}).strict();
const updateSchema = z.object({
  name: admissionFields.name.optional(),
  phone: admissionFields.phone.optional(),
  email: admissionFields.email.optional(),
  parentPhone: admissionFields.parentPhone.optional(),
  courseId: admissionFields.courseId.optional(),
  batchId: admissionFields.batchId.optional(),
  courseFeePaise: admissionFields.courseFeePaise.optional(),
  appliedOn: admissionFields.appliedOn.optional(),
  status: status.optional(),
}).strict().refine((value) => Object.keys(value).length > 0);
const querySchema = z.object({
  page: z.coerce.number().int().min(1).max(1_000_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().max(120).optional(),
  sort: z.string().trim().max(64).optional(),
  status: z.enum(["New", "Reviewing", "Approved", "Not Approved"]).optional(),
}).strict();

interface AdmissionRow extends Record<string, unknown> {
  id: string;
  code: string;
  name: string;
  phone: string;
  email: string | null;
  parentPhone: string | null;
  courseId: string | null;
  batchId: string | null;
  courseFeePaise: number | null;
  status: "New" | "Reviewing" | "Approved" | "Not Approved";
  appliedOn: string;
  studentId: string | null;
  decidedBy: string | null;
  decidedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

interface StudentRow extends Record<string, unknown> {
  id: string;
  prn: string;
  name: string;
  courseId: string | null;
  batchId: string | null;
}

const admissionSelect = `a.id, a.code, a.name, a.phone, a.email,
  a.parent_phone AS parentPhone, a.course_id AS courseId, c.name AS courseName,
  a.batch_id AS batchId, b.name AS batchName, a.course_fee_paise AS courseFeePaise,
  a.status, a.applied_on AS appliedOn, a.student_id AS studentId,
  a.decided_by AS decidedBy, a.decided_at AS decidedAt,
  a.created_at AS createdAt, a.updated_at AS updatedAt`;
const admissionFrom = `admissions AS a
  LEFT JOIN courses AS c ON c.id = a.course_id
  LEFT JOIN batches AS b ON b.id = a.batch_id`;
const studentSelect = `s.id, s.prn, s.name, s.email, s.phone,
  s.parent_phone AS parentPhone, s.course_id AS courseId, c.name AS courseName,
  s.batch_id AS batchId, b.name AS batchName, s.status, s.joined_on AS joinedOn,
  s.created_at AS createdAt, s.updated_at AS updatedAt`;
const studentFrom = `students AS s
  LEFT JOIN courses AS c ON c.id = s.course_id
  LEFT JOIN batches AS b ON b.id = s.batch_id`;

function requestIp(context: Context<AppEnvironment>): string | null {
  return context.req.header("cf-connecting-ip") ?? null;
}

function throwWriteError(error: unknown): never {
  if (error instanceof Error) {
    if (/UNIQUE constraint failed/i.test(error.message)) {
      throw new ApiError("CONFLICT", "An admission with these unique values already exists");
    }
    if (/FOREIGN KEY constraint failed|CHECK constraint failed|NOT NULL constraint failed/i.test(error.message)) {
      throw new ApiError("VALIDATION_ERROR", "One or more admission values are invalid");
    }
  }
  throw error;
}

function parseSort(value: string | undefined): string {
  if (!value) return "a.created_at DESC";
  const match = /^([a-zA-Z]+):(asc|desc)$/i.exec(value);
  if (!match) throw new ApiError("VALIDATION_ERROR", "Sort must use field:asc or field:desc");
  const columns: Record<string, string> = {
    code: "a.code",
    name: "a.name",
    status: "a.status",
    appliedOn: "a.applied_on",
    createdAt: "a.created_at",
    updatedAt: "a.updated_at",
    courseName: "c.name",
  };
  const column = columns[match[1]!];
  if (!column) throw new ApiError("VALIDATION_ERROR", "Sort field is not allowed");
  return `${column} ${match[2]!.toUpperCase()}`;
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

async function getAdmission(database: D1Database, id: string): Promise<AdmissionRow | null> {
  return database.prepare(`SELECT ${admissionSelect} FROM ${admissionFrom} WHERE a.id = ? LIMIT 1`)
    .bind(id).first<AdmissionRow>();
}

async function getStudent(database: D1Database, id: string): Promise<StudentRow | null> {
  return database.prepare(`SELECT ${studentSelect} FROM ${studentFrom} WHERE s.id = ? LIMIT 1`)
    .bind(id).first<StudentRow>();
}

async function validateRelations(
  database: D1Database,
  values: { courseId?: string | null; batchId?: string | null },
): Promise<void> {
  if (values.courseId) {
    const course = await database.prepare(
      "SELECT id FROM courses WHERE id = ? AND status = 'Active' AND archived_at IS NULL",
    ).bind(values.courseId).first();
    if (!course) throw new ApiError("VALIDATION_ERROR", "Course must be an active course");
  }
  if (values.batchId) {
    if (!values.courseId) {
      throw new ApiError("VALIDATION_ERROR", "A batch requires a course");
    }
    const batch = await database.prepare(
      `SELECT id FROM batches
       WHERE id = ? AND course_id = ? AND archived_at IS NULL`,
    ).bind(values.batchId, values.courseId).first();
    if (!batch) throw new ApiError("VALIDATION_ERROR", "Batch must belong to the selected course");
  }
}

function normalizeName(value: string): string {
  return value.trim().replace(/\s+/g, " ").toLowerCase();
}

function normalizePhone(value: string): string {
  return value.replace(/\D/g, "");
}

async function createAdmission(
  context: Context<AppEnvironment>,
): Promise<Response> {
  const values = await parseBody(context, createSchema);
  await validateRelations(context.env.DB, values);
  const counter = await context.env.DB.prepare(
    "UPDATE counters SET value = value + 1 WHERE key = 'adm' RETURNING value",
  ).first<{ value: number }>();
  if (!counter) throw new Error("Admission counter did not return a value");
  const id = prefixedUlid("adm");
  const code = `ADM-${String(counter.value).padStart(4, "0")}`;
  const at = new Date().toISOString();
  const user = authenticatedUser(context);
  const fields: Record<string, unknown> = {
    ...values,
    status: values.status ?? "New",
    email: values.email || null,
    parentPhone: values.parentPhone || null,
    courseId: values.courseId || null,
    batchId: values.batchId || null,
    courseFeePaise: values.courseFeePaise ?? null,
  };
  try {
    await context.env.DB.batch([
      context.env.DB.prepare(
        `INSERT INTO admissions
         (id, code, name, phone, email, parent_phone, course_id, batch_id,
          course_fee_paise, status, applied_on, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).bind(
        id, code, fields.name, fields.phone, fields.email, fields.parentPhone,
        fields.courseId, fields.batchId, fields.courseFeePaise, fields.status,
        fields.appliedOn, at, at,
      ),
      auditInsertStatement(context.env.DB, {
        actorUserId: user.id,
        action: "admission_created",
        entity: "admission",
        entityId: id,
        ip: requestIp(context),
        at,
      }),
    ]);
  } catch (error) {
    throwWriteError(error);
  }
  const record = await getAdmission(context.env.DB, id);
  if (!record) throw new Error("Created admission could not be loaded");
  return context.json({ data: record }, 201);
}

async function listAdmissions(context: Context<AppEnvironment>): Promise<Response> {
  const query = querySchema.parse(context.req.query());
  const predicates: string[] = [];
  const bindings: (string | number)[] = [];
  if (query.status) {
    predicates.push("a.status = ?");
    bindings.push(query.status);
  }
  if (query.search) {
    predicates.push(`(a.code LIKE ? ESCAPE '\\' OR a.name LIKE ? ESCAPE '\\'
      OR a.phone LIKE ? ESCAPE '\\' OR a.email LIKE ? ESCAPE '\\'
      OR a.parent_phone LIKE ? ESCAPE '\\'
      OR c.name LIKE ? ESCAPE '\\' OR b.name LIKE ? ESCAPE '\\')`);
    const search = `%${query.search.replace(/[\\%_]/g, "\\$&")}%`;
    bindings.push(search, search, search, search, search, search, search);
  }
  const where = predicates.length ? `WHERE ${predicates.join(" AND ")}` : "";
  const offset = (query.page - 1) * query.pageSize;
  const [count, records] = await Promise.all([
    context.env.DB.prepare(`SELECT COUNT(*) AS total FROM ${admissionFrom} ${where}`)
      .bind(...bindings).first<{ total: number }>(),
    context.env.DB.prepare(
      `SELECT ${admissionSelect} FROM ${admissionFrom} ${where}
       ORDER BY ${parseSort(query.sort)} LIMIT ? OFFSET ?`,
    ).bind(...bindings, query.pageSize, offset).all<AdmissionRow>(),
  ]);
  if (!count || !records.results) throw new Error("Admission list query returned incomplete results");
  return context.json({
    data: records.results,
    meta: { total: count.total, page: query.page, pageSize: query.pageSize },
  });
}

async function readAdmission(context: Context<AppEnvironment>): Promise<Response> {
  const id = idValue.parse(context.req.param("id"));
  const admission = await getAdmission(context.env.DB, id);
  if (!admission) throw new ApiError("NOT_FOUND", "Admission not found");
  return context.json({ data: admission });
}

async function updateAdmission(context: Context<AppEnvironment>): Promise<Response> {
  const id = idValue.parse(context.req.param("id"));
  const current = await getAdmission(context.env.DB, id);
  if (!current) throw new ApiError("NOT_FOUND", "Admission not found");
  if (current.status === "Approved") {
    throw new ApiError("CONFLICT", "Approved admissions are read-only");
  }
  const changes = await parseBody(context, updateSchema);
  const nextStatus = changes.status ?? current.status;
  if (nextStatus !== current.status) {
    const allowed = current.status === "New"
      ? ["Reviewing", "Not Approved"]
      : current.status === "Reviewing"
        ? ["Not Approved"]
        : ["Reviewing"];
    if (!allowed.includes(nextStatus)) {
      throw new ApiError("CONFLICT", `Cannot change admission status from ${current.status} to ${nextStatus}`);
    }
  }
  const merged = { ...current, ...changes };
  await validateRelations(context.env.DB, merged);
  const at = new Date().toISOString();
  const entries = Object.entries({
    name: changes.name,
    phone: changes.phone,
    email: changes.email === "" ? null : changes.email,
    parent_phone: changes.parentPhone === "" ? null : changes.parentPhone,
    course_id: changes.courseId === "" ? null : changes.courseId,
    batch_id: changes.batchId === "" ? null : changes.batchId,
    course_fee_paise: changes.courseFeePaise,
    status: changes.status,
    applied_on: changes.appliedOn,
  }).filter(([, value]) => value !== undefined);
  const assignments = entries.map(([column]) => `${column} = ?`);
  assignments.push("updated_at = ?");
  const action = nextStatus === "Not Approved" && current.status !== "Not Approved"
    ? "admission_rejected"
    : "admission_updated";
  const user = authenticatedUser(context);
  const details = JSON.stringify({ changed_fields: Object.keys(changes) });
  const auditId = prefixedUlid("aud");
  try {
    const result = await context.env.DB.batch([
      context.env.DB.prepare(
        `UPDATE admissions SET ${assignments.join(", ")}
         WHERE id = ? AND status = ? AND student_id IS NULL`,
      ).bind(...entries.map(([, value]) => value), at, id, current.status),
      context.env.DB.prepare(
        `INSERT INTO audit_log
         (id, actor_user_id, action, entity, entity_id, details, ip, at, created_at, updated_at)
         SELECT ?, ?, ?, 'admission', ?, ?, ?, ?, ?, ?
         WHERE EXISTS (
           SELECT 1 FROM admissions WHERE id = ? AND updated_at = ? AND status != 'Approved'
         )`,
      ).bind(auditId, user.id, action, id, details, requestIp(context), at, at, at, id, at),
    ]);
    if (result[0]?.meta.changes !== 1) {
      const latest = await getAdmission(context.env.DB, id);
      if (!latest) throw new ApiError("NOT_FOUND", "Admission not found");
      if (latest.status === "Approved") {
        throw new ApiError("CONFLICT", "Approved admissions are read-only");
      }
      throw new ApiError("CONFLICT", "Admission changed while it was being updated");
    }
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throwWriteError(error);
  }
  const record = await getAdmission(context.env.DB, id);
  if (!record) throw new ApiError("NOT_FOUND", "Admission not found");
  return context.json({ data: record });
}

async function deleteAdmission(context: Context<AppEnvironment>): Promise<Response> {
  const id = idValue.parse(context.req.param("id"));
  const current = await getAdmission(context.env.DB, id);
  if (!current) throw new ApiError("NOT_FOUND", "Admission not found");
  if (current.status === "Approved") {
    throw new ApiError("CONFLICT", "Approved admissions cannot be deleted");
  }
  const at = new Date().toISOString();
  const user = authenticatedUser(context);
  const auditId = prefixedUlid("aud");
  const result = await context.env.DB.batch([
    context.env.DB.prepare(
      "DELETE FROM admissions WHERE id = ? AND status != 'Approved' AND student_id IS NULL",
    ).bind(id),
    context.env.DB.prepare(
      `INSERT INTO audit_log
       (id, actor_user_id, action, entity, entity_id, details, ip, at, created_at, updated_at)
       SELECT ?, ?, 'admission_deleted', 'admission', ?, '{}', ?, ?, ?, ?
       WHERE NOT EXISTS (SELECT 1 FROM admissions WHERE id = ? AND status = 'Approved')`,
    ).bind(auditId, user.id, id, requestIp(context), at, at, at, id),
  ]);
  if (result[0]?.meta.changes !== 1) {
    const latest = await getAdmission(context.env.DB, id);
    if (!latest) throw new ApiError("NOT_FOUND", "Admission not found");
    throw new ApiError("CONFLICT", "Approved admissions cannot be deleted");
  }
  return context.body(null, 204);
}

async function approveAdmission(context: Context<AppEnvironment>): Promise<Response> {
  const id = idValue.parse(context.req.param("id"));
  const unexpected = Object.keys(context.req.query()).filter((key) => key !== "force");
  if (unexpected.length) throw new ApiError("VALIDATION_ERROR", "Unexpected query parameter");
  const forceValue = context.req.query("force");
  if (forceValue !== undefined && forceValue !== "true" && forceValue !== "false") {
    throw new ApiError("VALIDATION_ERROR", "force must be true or false");
  }
  const force = forceValue === "true";
  const admission = await getAdmission(context.env.DB, id);
  if (!admission) throw new ApiError("NOT_FOUND", "Admission not found");
  if (admission.studentId) {
    const student = await getStudent(context.env.DB, admission.studentId);
    if (!student) throw new Error("Admission refers to a missing student");
    return context.json({ data: { student, credentials: null } });
  }
  if (admission.status === "Approved") {
    throw new ApiError("CONFLICT", "Approved admission has no linked student");
  }
  if (!admission.courseId) {
    throw new ApiError("VALIDATION_ERROR", "A course is required before approving an admission");
  }
  if (admission.status === "Not Approved") {
    throw new ApiError("CONFLICT", "Move this admission to Reviewing before approving it");
  }
  await validateRelations(context.env.DB, admission);

  const students = await context.env.DB.prepare(
    "SELECT id, name, phone FROM students WHERE archived_at IS NULL",
  ).all<{ id: string; name: string; phone: string }>();
  if (!students.results) throw new Error("Possible duplicate student query returned no result");
  const duplicate = students.results.find((student) =>
    normalizeName(student.name) === normalizeName(admission.name)
    && normalizePhone(student.phone) === normalizePhone(admission.phone));
  if (duplicate && !force) {
    const latest = await getAdmission(context.env.DB, id);
    if (latest?.studentId) {
      const student = await getStudent(context.env.DB, latest.studentId);
      if (!student) throw new Error("Admission refers to a missing student");
      return context.json({ data: { student, credentials: null } });
    }
    throw new ApiError("CONFLICT", "A possible duplicate student already exists", {
      possibleDuplicateStudentId: duplicate.id,
    });
  }

  const pepper = context.env.PEPPER;
  if (!pepper) throw new ApiError("INTERNAL", "An unexpected error occurred");
  const counter = await context.env.DB.prepare(
    `INSERT INTO counters (key, value) VALUES ('prn', 1)
     ON CONFLICT(key) DO UPDATE SET value = value + 1
     RETURNING value`,
  ).first<{ value: number }>();
  if (!counter) throw new Error("PRN counter did not return a value");

  const actor = authenticatedUser(context);
  const studentId = prefixedUlid("stu");
  const prn = `SCA${String(counter.value).padStart(4, "0")}`;
  const at = new Date().toISOString();
  const studentInsert = context.env.DB.prepare(
    `INSERT INTO students
     (id, prn, name, email, phone, parent_phone, course_id, batch_id, status,
      joined_on, created_at, updated_at)
     SELECT ?, ?, ?, ?, ?, ?, ?, ?, 'Active', ?, ?, ?
     WHERE EXISTS (
       SELECT 1 FROM admissions
       WHERE id = ? AND status IN ('New', 'Reviewing') AND student_id IS NULL
     )`,
  ).bind(
    studentId, prn, admission.name, admission.email, admission.phone, admission.parentPhone,
    admission.courseId, admission.batchId, admission.appliedOn, at, at, id,
  );
  const feeInsert = admission.courseFeePaise && admission.courseFeePaise > 0
    ? context.env.DB.prepare(
      `INSERT INTO fee_plans (student_id, total_paise, updated_by, created_at, updated_at)
       SELECT ?, ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM students WHERE id = ?)`,
    ).bind(studentId, admission.courseFeePaise, actor.id, at, at, studentId)
    : null;
  const auditId = prefixedUlid("aud");
  const auditInsert = context.env.DB.prepare(
    `INSERT INTO audit_log
     (id, actor_user_id, action, entity, entity_id, details, ip, at, created_at, updated_at)
     SELECT ?, ?, 'admission_approved', 'admission', ?, '{}', ?, ?, ?, ?
     WHERE EXISTS (
       SELECT 1 FROM admissions
       WHERE id = ? AND status = 'Approved' AND student_id = ? AND decided_at = ?
     )`,
  ).bind(auditId, actor.id, id, requestIp(context), at, at, at, id, studentId, at);
  try {
    const result = await createUserWithTempPassword(
      context.env.DB,
      { role: "student", loginId: prn, name: admission.name, studentId },
      pepper,
      {
        beforeUserInsert: [studentInsert],
        studentMustExist: studentId,
        afterUserInsert: [
          ...(feeInsert ? [feeInsert] : []),
          context.env.DB.prepare(
            `UPDATE admissions
             SET status = 'Approved', student_id = ?, decided_by = ?, decided_at = ?, updated_at = ?
             WHERE id = ? AND status IN ('New', 'Reviewing') AND student_id IS NULL
               AND EXISTS (SELECT 1 FROM students WHERE id = ?)`,
          ).bind(studentId, actor.id, at, at, id, studentId),
          auditInsert,
        ],
      },
    );
    if (result.userCreated) {
      const student = await getStudent(context.env.DB, studentId);
      if (!student) throw new Error("Approved student could not be loaded");
      return context.json({
        data: {
          student,
          credentials: { loginId: prn, temporaryPassword: result.temporaryPassword },
        },
      });
    }
  } catch (error) {
    throwWriteError(error);
  }
  const latest = await getAdmission(context.env.DB, id);
  if (latest?.studentId) {
    const student = await getStudent(context.env.DB, latest.studentId);
    if (!student) throw new Error("Admission refers to a missing student");
    return context.json({ data: { student, credentials: null } });
  }
  throw new ApiError("CONFLICT", "Admission changed while it was being approved");
}

export function registerAdmissionRoutes(app: Hono<AppEnvironment>): void {
  const adminOnly = requireRole("admin");
  app.get("/api/v1/admissions", adminOnly, listAdmissions);
  app.get("/api/v1/admissions/:id", adminOnly, readAdmission);
  app.post("/api/v1/admissions", adminOnly, createAdmission);
  app.put("/api/v1/admissions/:id", adminOnly, updateAdmission);
  app.delete("/api/v1/admissions/:id", adminOnly, deleteAdmission);
  app.post("/api/v1/admissions/:id/approve", adminOnly, approveAdmission);
}
