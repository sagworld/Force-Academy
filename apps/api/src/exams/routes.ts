import { z } from "zod";
import type { Context, Hono } from "hono";
import { prefixedUlid } from "../../../../shared/ids.js";
import type { AppEnvironment, AuthenticatedUser } from "../bindings.js";
import { auditInsertStatement } from "../audit.js";
import { authenticatedUser, requireAuth, requireRole } from "../auth.js";
import { ApiError } from "../errors.js";
import {
  finalizeAllOverdueAttempts, finalizeAttempt, finalizeOverdueAttempts, getAttempt,
} from "./grading.js";

const idValue = z.string().trim().min(1).max(64);
const pageFields = {
  page: z.coerce.number().int().min(1).max(1_000_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
};
const pageSchema = z.object(pageFields).strict();
const examListSchema = z.object({
  ...pageFields,
  search: z.string().trim().max(120).optional(),
  subject: z.string().trim().max(120).optional(),
  status: z.enum(["Draft", "Scheduled", "Closed"]).optional(),
  sort: z.string().trim().max(48).optional(),
}).strict();
const timestampSchema = z.string().datetime({ offset: true }).transform((value) =>
  new Date(value).toISOString());
const examInputSchema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  subject: z.string().trim().min(1).max(120).optional(),
  description: z.string().trim().max(4000).nullable().optional(),
  scheduledAt: timestampSchema.optional(),
  closesAt: timestampSchema.nullable().optional(),
  durationMinutes: z.number().int().min(1).max(600).optional(),
  batchIds: z.array(idValue).max(100).optional().superRefine((ids, context) => {
    if (!ids) return;
    if (new Set(ids).size !== ids.length) {
      context.addIssue({ code: z.ZodIssueCode.custom, message: "Batch IDs must be unique" });
    }
  }),
  attachmentFileId: idValue.nullable().optional(),
}).strict();
const questionListSchema = z.object({
  questions: z.array(z.object({
    text: z.string().trim().min(1).max(1000),
    options: z.array(z.string().trim().min(1).max(300)).min(2).max(6),
    correctIndex: z.number().int().min(0).max(5),
  }).strict().superRefine((question, context) => {
    if (question.correctIndex >= question.options.length) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["correctIndex"],
        message: "Correct option must be one of the question options",
      });
    }
  })).max(100),
}).strict();
const statusSchema = z.object({
  status: z.enum(["Draft", "Scheduled", "Closed"]),
}).strict();
const approvalSchema = z.object({
  status: z.enum(["Approved", "Rejected"]),
  note: z.string().trim().max(500).optional(),
}).strict();
const answersSchema = z.object({
  answers: z.array(z.object({
    questionId: idValue,
    selectedIndex: z.number().int().min(0).nullable(),
  }).strict()).max(100).superRefine((answers, context) => {
    const ids = new Set<string>();
    answers.forEach((answer, index) => {
      if (ids.has(answer.questionId)) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          path: [index, "questionId"],
          message: "Question IDs must be unique",
        });
      }
      ids.add(answer.questionId);
    });
  }),
}).strict();
const submitSchema = z.object({
  answers: answersSchema.shape.answers.optional(),
  violationCount: z.number().int().min(0).max(1_000_000).optional(),
}).strict();

interface ExamRow {
  id: string;
  title: string;
  subject: string;
  description: string | null;
  scheduledAt: string;
  closesAt: string | null;
  durationMinutes: number;
  status: "Draft" | "Scheduled" | "Closed";
  attachmentFileId: string | null;
  attachmentName: string | null;
  attachmentMime: string | null;
  attachmentSizeBytes: number | null;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  archivedAt: string | null;
  batchIdsJson: string;
  batchesJson: string;
  questionsJson?: string;
  questionCount: number;
  attemptId: string | null;
  attemptStatus: string | null;
  attemptDeadlineAt: string | null;
  publishedScore: number | null;
  publishedTotal: number | null;
  publishedPercentage: number | null;
  publishedRank: number | null;
  publishedPercentile: number | null;
  publishedLabel: string | null;
  resultsPublishedAt: string | null;
  resultCount: number;
  publishedResultCount: number;
}

interface ExamBaseRow {
  id: string;
  title: string;
  subject: string;
  description: string | null;
  scheduled_at: string;
  closes_at: string | null;
  duration_minutes: number;
  status: "Draft" | "Scheduled" | "Closed";
  attachment_file_id: string | null;
  created_by: string;
  created_at: string;
  updated_at: string;
  archived_at: string | null;
}

interface QuestionRow {
  id: string;
  position: number;
  text: string;
  options: string;
  correctIndex?: number;
}

function parseSort(value?: string): string {
  if (!value) return "e.scheduled_at DESC, e.id ASC";
  const match = /^([a-zA-Z]+):(asc|desc)$/i.exec(value);
  if (!match) throw new ApiError("VALIDATION_ERROR", "Sort must use field:asc or field:desc");
  const columns: Record<string, string> = {
    title: "e.title",
    subject: "e.subject",
    scheduledAt: "e.scheduled_at",
    durationMinutes: "e.duration_minutes",
    status: "e.status",
    createdAt: "e.created_at",
  };
  const column = columns[match[1]!];
  if (!column) throw new ApiError("VALIDATION_ERROR", "Sort field is not allowed");
  return `${column} ${match[2]!.toUpperCase()}, e.id ASC`;
}

function scopeForTeacher(user: AuthenticatedUser, alias = "e"): { sql: string; bindings: string[] } {
  if (!user.trainerId) return { sql: `${alias}.created_by = ? AND NOT EXISTS (
    SELECT 1 FROM exam_batches AS scope_eb WHERE scope_eb.exam_id = ${alias}.id
  )`, bindings: [user.id] };
  return {
    sql: `${alias}.created_by = ? AND NOT EXISTS (
      SELECT 1 FROM exam_batches AS scope_eb
      INNER JOIN batches AS scope_b ON scope_b.id = scope_eb.batch_id
      WHERE scope_eb.exam_id = ${alias}.id AND scope_b.trainer_id != ?
    )`,
    bindings: [user.id, user.trainerId],
  };
}

function examSelect(withQuestions: boolean, studentId?: string): string {
  const questions = withQuestions
    ? `COALESCE((SELECT json_group_array(json_object(
        'id', q.id, 'position', q.position, 'text', q.text,
        'options', json(q.options), 'correctIndex', q.correct_index
      )) FROM exam_questions AS q WHERE q.exam_id = e.id ORDER BY q.position), '[]') AS questionsJson,`
    : "";
  const attemptJoin = studentId
    ? `LEFT JOIN exam_attempts AS a ON a.exam_id = e.id AND a.student_id = ?
       LEFT JOIN results AS r ON r.attempt_id = a.id AND r.published_at IS NOT NULL`
    : `LEFT JOIN exam_attempts AS a ON 1 = 0 LEFT JOIN results AS r ON 1 = 0`;
  return `e.id, e.title, e.subject, e.description, e.scheduled_at AS scheduledAt,
    e.closes_at AS closesAt, e.duration_minutes AS durationMinutes, e.status,
    e.attachment_file_id AS attachmentFileId, f.original_name AS attachmentName,
    f.mime AS attachmentMime, f.size_bytes AS attachmentSizeBytes,
    e.created_by AS createdBy, e.created_at AS createdAt, e.updated_at AS updatedAt,
    e.archived_at AS archivedAt,
    COALESCE((SELECT json_group_array(eb.batch_id) FROM exam_batches AS eb
      WHERE eb.exam_id = e.id), '[]') AS batchIdsJson,
    COALESCE((SELECT json_group_array(json_object('id', b.id, 'name', b.name))
      FROM exam_batches AS eb INNER JOIN batches AS b ON b.id = eb.batch_id
      WHERE eb.exam_id = e.id), '[]') AS batchesJson,
    ${questions}
    (SELECT COUNT(*) FROM exam_questions AS qc WHERE qc.exam_id = e.id) AS questionCount,
    a.id AS attemptId, a.status AS attemptStatus, a.deadline_at AS attemptDeadlineAt,
    r.score AS publishedScore, r.total AS publishedTotal,
    r.percentage AS publishedPercentage, r.rank AS publishedRank,
    r.percentile AS publishedPercentile, r.label AS publishedLabel,
    (SELECT MAX(published_at) FROM results WHERE exam_id = e.id) AS resultsPublishedAt,
    (SELECT COUNT(*) FROM results WHERE exam_id = e.id) AS resultCount,
    (SELECT COUNT(*) FROM results WHERE exam_id = e.id AND published_at IS NOT NULL)
      AS publishedResultCount
    FROM exams AS e
    LEFT JOIN files AS f ON f.id = e.attachment_file_id AND f.status = 'active'
    ${attemptJoin}`;
}

function parseJson<T>(value: string, field: string): T {
  try {
    return JSON.parse(value) as T;
  } catch {
    throw new Error(`Stored exam ${field} is not valid JSON`);
  }
}

function mapExam(row: ExamRow, includeQuestions: boolean, studentView = false) {
  const batches = parseJson<Array<{ id: string; name: string }>>(row.batchesJson, "batches");
  const result = {
    id: row.id,
    title: row.title,
    subject: row.subject,
    description: row.description,
    scheduledAt: row.scheduledAt,
    closesAt: row.closesAt,
    durationMinutes: row.durationMinutes,
    status: row.status,
    attachment: row.attachmentFileId && row.attachmentName
      ? {
        id: row.attachmentFileId,
        name: row.attachmentName,
        mime: row.attachmentMime,
        sizeBytes: row.attachmentSizeBytes,
      }
      : null,
    createdBy: row.createdBy,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    batches,
    questionCount: row.questionCount,
    resultsPublishedAt: row.resultsPublishedAt,
    resultCount: row.resultCount,
    publishedResultCount: row.publishedResultCount,
    ...(studentView ? {
      attempt: row.attemptId
        ? {
          id: row.attemptId,
          status: row.attemptStatus,
          deadlineAt: row.attemptDeadlineAt,
          ...(row.publishedScore === null ? {} : {
            score: row.publishedScore,
            total: row.publishedTotal,
            percentage: row.publishedPercentage,
            rank: row.publishedRank,
            percentile: row.publishedPercentile,
            label: row.publishedLabel,
          }),
        }
        : null,
    } : {}),
    ...(includeQuestions ? {
      questions: parseJson<Array<{
        id: string;
        position: number;
        text: string;
        options: string[];
        correctIndex: number;
      }>>(row.questionsJson ?? "[]", "questions"),
    } : {}),
  };
  return result;
}

function userCanManage(user: AuthenticatedUser, exam: ExamBaseRow): boolean {
  return user.role === "admin" || (user.role === "teacher" && exam.created_by === user.id);
}

async function getExamBase(
  database: D1Database,
  examId: string,
): Promise<ExamBaseRow | null> {
  return database.prepare(
    `SELECT id, title, subject, description, scheduled_at, closes_at,
      duration_minutes, status, attachment_file_id, created_by, created_at,
      updated_at, archived_at
     FROM exams WHERE id = ? LIMIT 1`,
  ).bind(examId).first<ExamBaseRow>();
}

export async function assertExamManager(
  database: D1Database,
  user: AuthenticatedUser,
  examId: string,
): Promise<ExamBaseRow> {
  const exam = await getExamBase(database, examId);
  if (!exam || exam.archived_at || !userCanManage(user, exam)) {
    throw new ApiError("NOT_FOUND", "Exam not found");
  }
  if (user.role === "teacher") {
    const scope = scopeForTeacher(user);
    const visible = await database.prepare(
      `SELECT e.id FROM exams AS e WHERE e.id = ? AND ${scope.sql} LIMIT 1`,
    ).bind(examId, ...scope.bindings).first<{ id: string }>();
    if (!visible) throw new ApiError("NOT_FOUND", "Exam not found");
  }
  const approval = await database.prepare(
    "SELECT status FROM exam_approval_requests WHERE exam_id = ? LIMIT 1",
  ).bind(examId).first<{ status: "Pending" | "Approved" | "Rejected" }>();
  if (approval?.status === "Pending") {
    throw new ApiError("CONFLICT", "Prime papers must be approved or rejected from the approval queue");
  }
  return exam;
}

async function getApprovalStatus(
  database: D1Database,
  examId: string,
): Promise<"Pending" | "Approved" | "Rejected" | null> {
  const row = await database.prepare(
    "SELECT status FROM exam_approval_requests WHERE exam_id = ? LIMIT 1",
  ).bind(examId).first<{ status: "Pending" | "Approved" | "Rejected" }>();
  return row?.status ?? null;
}

async function assertBatchIds(
  database: D1Database,
  user: AuthenticatedUser,
  batchIds: string[],
): Promise<void> {
  if (batchIds.length === 0) return;
  const rows = await database.prepare(
    `SELECT id FROM batches
     WHERE archived_at IS NULL AND id IN (SELECT value FROM json_each(?))
       ${user.role === "teacher" ? "AND trainer_id = ?" : ""}`,
  ).bind(...(user.role === "teacher"
    ? [JSON.stringify(batchIds), user.trainerId ?? ""]
    : [JSON.stringify(batchIds)])).all<{ id: string }>();
  if (!rows.results || rows.results.length !== batchIds.length) {
    throw new ApiError("NOT_FOUND", "One or more batches are not available");
  }
}

async function assertAttachment(
  database: D1Database,
  user: AuthenticatedUser,
  fileId: string | null | undefined,
  currentFileId: string | null,
): Promise<void> {
  if (!fileId || fileId === currentFileId) return;
  const file = await database.prepare(
    `SELECT id, status, uploaded_by AS uploadedBy FROM files
     WHERE id = ? AND purpose = 'exam_attachment' LIMIT 1`,
  ).bind(fileId).first<{ id: string; status: string; uploadedBy: string }>();
  if (!file || file.status !== "pending" || file.uploadedBy !== user.id) {
    throw new ApiError("NOT_FOUND", "Exam attachment not found");
  }
}

async function listExams(context: Context<AppEnvironment>): Promise<Response> {
  const query = examListSchema.parse(context.req.query());
  const user = authenticatedUser(context);
  const predicates = ["e.archived_at IS NULL"];
  const bindings: (string | number)[] = [];
  let includeQuestions = user.role !== "student";
  const studentView = user.role === "student";
  let studentId: string | undefined;

  if (user.role === "admin") {
    predicates.push(`NOT EXISTS (
      SELECT 1 FROM exam_approval_requests AS hidden
      WHERE hidden.exam_id = e.id AND hidden.status IN ('Pending', 'Rejected')
    )`);
  } else if (user.role === "teacher") {
    const scope = scopeForTeacher(user);
    predicates.push(scope.sql);
    bindings.push(...scope.bindings);
  } else {
    if (!user.studentId) throw new ApiError("NOT_FOUND", "Student not found");
    studentId = user.studentId;
    await finalizeAllOverdueAttempts(context.env.DB, new Date(), studentId);
    predicates.push(`EXISTS (
      SELECT 1 FROM exam_batches AS eb
      INNER JOIN students AS s ON s.batch_id = eb.batch_id
      WHERE eb.exam_id = e.id AND s.id = ? AND s.status = 'Active'
    )`);
    predicates.push(`(
      (e.status = 'Scheduled' AND (
        (e.scheduled_at <= ? AND (e.closes_at IS NULL OR e.closes_at > ?))
        OR (EXISTS (SELECT 1 FROM exam_approval_requests AS approved
          WHERE approved.exam_id = e.id AND approved.status = 'Approved')
          AND (e.closes_at IS NULL OR e.closes_at > ?))
      ))
      OR EXISTS (SELECT 1 FROM exam_attempts AS seen
        WHERE seen.exam_id = e.id AND seen.student_id = ?)
    )`);
    const now = new Date().toISOString();
    bindings.push(studentId, now, now, now, studentId);
    includeQuestions = false;
  }
  if (query.search) {
    predicates.push("(e.title LIKE ? OR e.subject LIKE ?)");
    bindings.push(`%${query.search}%`, `%${query.search}%`);
  }
  if (query.subject) {
    predicates.push("e.subject = ?");
    bindings.push(query.subject);
  }
  if (query.status && user.role !== "student") {
    predicates.push("e.status = ?");
    bindings.push(query.status);
  }
  const where = predicates.join(" AND ");
  const offset = (query.page - 1) * query.pageSize;
  const listSelect = examSelect(includeQuestions, studentId);
  const count = await context.env.DB.prepare(
    `SELECT COUNT(*) AS total FROM exams AS e WHERE ${where}`,
  ).bind(...bindings).first<{ total: number }>();
  if (!count) throw new Error("Exam count query returned no result");
  const records = await context.env.DB.prepare(
    `SELECT ${listSelect}
     WHERE ${where}
     ORDER BY ${user.role === "student" && !query.sort
       ? "e.scheduled_at ASC, e.id ASC"
       : parseSort(query.sort)}
     LIMIT ? OFFSET ?`,
  ).bind(...(studentId ? [studentId, ...bindings, query.pageSize, offset] : [...bindings, query.pageSize, offset]))
    .all<ExamRow>();
  if (!records.results) throw new Error("Exam list query returned no result");
  return context.json({
    data: records.results.map((row) => mapExam(row, includeQuestions, studentView)),
    meta: { total: count.total, page: query.page, pageSize: query.pageSize },
  });
}

async function readExam(context: Context<AppEnvironment>): Promise<Response> {
  const id = idValue.parse(context.req.param("id"));
  const user = authenticatedUser(context);
  const includeQuestions = user.role !== "student";
  let studentId: string | undefined;
  let predicate = "e.id = ? AND e.archived_at IS NULL";
  const bindings: (string | number)[] = [id];
  if (user.role === "teacher") {
    const scope = scopeForTeacher(user);
    predicate += ` AND ${scope.sql}`;
    bindings.push(...scope.bindings);
  } else if (user.role === "student") {
    if (!user.studentId) throw new ApiError("NOT_FOUND", "Exam not found");
    studentId = user.studentId;
    await finalizeAllOverdueAttempts(context.env.DB, new Date(), studentId, id);
    const now = new Date().toISOString();
    predicate += ` AND (
      EXISTS (SELECT 1 FROM exam_batches AS eb INNER JOIN students AS s ON s.batch_id = eb.batch_id
        WHERE eb.exam_id = e.id AND s.id = ? AND s.status = 'Active')
      AND ((e.status = 'Scheduled' AND (
        (e.scheduled_at <= ? AND (e.closes_at IS NULL OR e.closes_at > ?))
        OR (EXISTS (SELECT 1 FROM exam_approval_requests AS approved
          WHERE approved.exam_id = e.id AND approved.status = 'Approved')
          AND (e.closes_at IS NULL OR e.closes_at > ?))
      ))
        OR EXISTS (SELECT 1 FROM exam_attempts AS a
          WHERE a.exam_id = e.id AND a.student_id = ?))
    )`;
    bindings.push(studentId, now, now, now, studentId);
  }
  const attemptJoin = studentId
    ? `LEFT JOIN exam_attempts AS a ON a.exam_id = e.id AND a.student_id = ?
       LEFT JOIN results AS r ON r.attempt_id = a.id AND r.published_at IS NOT NULL`
    : `LEFT JOIN exam_attempts AS a ON 1 = 0 LEFT JOIN results AS r ON 1 = 0`;
  const selection = examSelect(includeQuestions, studentId);
  const row = await context.env.DB.prepare(
    `SELECT ${selection} WHERE ${predicate} LIMIT 1`,
  ).bind(...(studentId ? [studentId, ...bindings] : bindings)).first<ExamRow>();
  if (!row) throw new ApiError("NOT_FOUND", "Exam not found");
  return context.json({ data: mapExam(row, includeQuestions, Boolean(studentId)) });
}

async function saveExam(context: Context<AppEnvironment>, isCreate: boolean): Promise<Response> {
  const user = authenticatedUser(context);
  const input = await parseJsonBody(context, examInputSchema);
  const id = isCreate ? prefixedUlid("exm") : idValue.parse(context.req.param("id"));
  const existing = isCreate ? null : await assertExamManager(context.env.DB, user, id);
  if (!isCreate && await getApprovalStatus(context.env.DB, id)) {
    throw new ApiError("CONFLICT", "Papers received from Prime cannot be edited here");
  }
  if (isCreate && (
    input.title === undefined || input.subject === undefined
    || input.scheduledAt === undefined || input.durationMinutes === undefined
  )) {
    throw new ApiError("VALIDATION_ERROR", "Title, subject, schedule, and duration are required");
  }
  if (!isCreate && Object.keys(input).length === 0) {
    throw new ApiError("VALIDATION_ERROR", "At least one exam field is required");
  }

  const currentBatchRows = isCreate ? { results: [] as { batchId: string }[] } : await context.env.DB.prepare(
    "SELECT batch_id AS batchId FROM exam_batches WHERE exam_id = ?",
  ).bind(id).all<{ batchId: string }>();
  if (!currentBatchRows.results) throw new Error("Exam batch query returned no result");
  const batchIds = input.batchIds ?? currentBatchRows.results.map((row) => row.batchId);
  await assertBatchIds(context.env.DB, user, batchIds);
  await assertAttachment(context.env.DB, user, input.attachmentFileId, existing?.attachment_file_id ?? null);

  const now = new Date().toISOString();
  const title = input.title ?? existing?.title ?? "";
  const subject = input.subject ?? existing?.subject ?? "";
  const description = input.description === undefined ? existing?.description ?? null : input.description;
  const scheduledAt = input.scheduledAt ?? existing?.scheduled_at ?? now;
  const closesAt = input.closesAt === undefined ? existing?.closes_at ?? null : input.closesAt;
  const durationMinutes = input.durationMinutes ?? existing?.duration_minutes ?? 30;
  const attachmentFileId = input.attachmentFileId === undefined
    ? existing?.attachment_file_id ?? null
    : input.attachmentFileId;
  if (closesAt && closesAt <= scheduledAt) {
    throw new ApiError("VALIDATION_ERROR", "Closing time must be after the scheduled time");
  }

  const statements = isCreate
    ? [
      context.env.DB.prepare(
        `INSERT INTO exams
         (id, title, subject, description, scheduled_at, closes_at, duration_minutes,
          status, attachment_file_id, created_by, archived_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'Draft', ?, ?, NULL, ?, ?)`,
      ).bind(id, title, subject, description, scheduledAt, closesAt, durationMinutes,
        attachmentFileId, user.id, now, now),
      context.env.DB.prepare(
        `INSERT INTO exam_batches (exam_id, batch_id)
         SELECT ?, value FROM json_each(?)`,
      ).bind(id, JSON.stringify(batchIds)),
      ...(attachmentFileId ? [context.env.DB.prepare(
        "UPDATE files SET status = 'active', updated_at = ? WHERE id = ? AND status = 'pending'",
      ).bind(now, attachmentFileId)] : []),
      auditInsertStatement(context.env.DB, {
        actorUserId: user.id, action: "exam_created", entity: "exam", entityId: id,
        details: { batchIds, hasAttachment: Boolean(attachmentFileId) }, ip: null, at: now,
      }),
    ]
    : [
      context.env.DB.prepare(
        `UPDATE exams SET title = ?, subject = ?, description = ?, scheduled_at = ?,
          closes_at = ?, duration_minutes = ?, attachment_file_id = ?, updated_at = ?
         WHERE id = ?`,
      ).bind(title, subject, description, scheduledAt, closesAt, durationMinutes,
        attachmentFileId, now, id),
      context.env.DB.prepare("DELETE FROM exam_batches WHERE exam_id = ?").bind(id),
      context.env.DB.prepare(
        `INSERT INTO exam_batches (exam_id, batch_id)
         SELECT ?, value FROM json_each(?)`,
      ).bind(id, JSON.stringify(batchIds)),
      ...(attachmentFileId && attachmentFileId !== existing?.attachment_file_id
        ? [context.env.DB.prepare(
          "UPDATE files SET status = 'active', updated_at = ? WHERE id = ? AND status = 'pending'",
        ).bind(now, attachmentFileId)]
        : []),
      ...(existing?.attachment_file_id && existing.attachment_file_id !== attachmentFileId
        ? [context.env.DB.prepare(
          "UPDATE files SET status = 'deleting', updated_at = ? WHERE id = ? AND status = 'active'",
        ).bind(now, existing.attachment_file_id)]
        : []),
      auditInsertStatement(context.env.DB, {
        actorUserId: user.id, action: "updated", entity: "exam", entityId: id,
        details: { batchIds, hasAttachment: Boolean(attachmentFileId) }, ip: null, at: now,
      }),
    ];
  await context.env.DB.batch(statements);
  const saved = await loadExam(context.env.DB, id, true);
  if (!saved) throw new Error("Saved exam could not be loaded");
  return context.json({ data: saved }, isCreate ? 201 : 200);
}

async function loadExam(database: D1Database, id: string, withQuestions: boolean) {
  const row = await database.prepare(
    `SELECT ${examSelect(withQuestions)} WHERE e.id = ? LIMIT 1`,
  ).bind(id).first<ExamRow>();
  return row ? mapExam(row, withQuestions) : null;
}

async function replaceQuestions(context: Context<AppEnvironment>): Promise<Response> {
  const user = authenticatedUser(context);
  const id = idValue.parse(context.req.param("id"));
  const exam = await assertExamManager(context.env.DB, user, id);
  if (await getApprovalStatus(context.env.DB, id)) {
    throw new ApiError("CONFLICT", "Papers received from Prime cannot be edited here");
  }
  const { questions } = await parseJsonBody(context, questionListSchema);
  const hasAttempt = await context.env.DB.prepare(
    "SELECT id FROM exam_attempts WHERE exam_id = ? LIMIT 1",
  ).bind(id).first<{ id: string }>();
  if (hasAttempt) throw new ApiError("CONFLICT", "Questions cannot be changed after an attempt exists");
  const rows = questions.map((question, index) => ({
    id: prefixedUlid("que"),
    position: index + 1,
    ...question,
  }));
  const now = new Date().toISOString();
  await context.env.DB.batch([
    context.env.DB.prepare("DELETE FROM exam_questions WHERE exam_id = ?").bind(id),
    context.env.DB.prepare(
      `INSERT INTO exam_questions (id, exam_id, position, text, options, correct_index, created_at)
       SELECT json_extract(item.value, '$.id'), ?, json_extract(item.value, '$.position'),
         json_extract(item.value, '$.text'), json_extract(item.value, '$.options'),
         json_extract(item.value, '$.correctIndex'), ?
       FROM json_each(?) AS item`,
    ).bind(id, now, JSON.stringify(rows)),
    context.env.DB.prepare("UPDATE exams SET updated_at = ? WHERE id = ?").bind(now, id),
    auditInsertStatement(context.env.DB, {
      actorUserId: user.id, action: "questions_replaced", entity: "exam", entityId: id,
      details: { questionCount: rows.length }, ip: null, at: now,
    }),
  ]);
  const saved = await loadExam(context.env.DB, id, true);
  if (!saved) throw new Error("Updated exam could not be loaded");
  return context.json({ data: saved });
}

async function changeExamStatus(context: Context<AppEnvironment>): Promise<Response> {
  const user = authenticatedUser(context);
  const id = idValue.parse(context.req.param("id"));
  await assertExamManager(context.env.DB, user, id);
  const { status } = await parseJsonBody(context, statusSchema);
  const approvalStatus = await getApprovalStatus(context.env.DB, id);
  if (
    approvalStatus === "Pending" ||
    approvalStatus === "Rejected" ||
    (approvalStatus === "Approved" && status !== "Closed")
  ) {
    throw new ApiError("CONFLICT", "Prime paper decisions must use the approval workflow");
  }
  if (status === "Scheduled") {
    const counts = await context.env.DB.prepare(
      `SELECT
        (SELECT COUNT(*) FROM exam_questions WHERE exam_id = ?) AS questions,
        (SELECT COUNT(*) FROM exam_batches WHERE exam_id = ?) AS batches`,
    ).bind(id, id).first<{ questions: number; batches: number }>();
    if (!counts) throw new Error("Exam scheduling requirements query returned no result");
    if (counts.questions < 1 || counts.batches < 1) {
      throw new ApiError("CONFLICT", "A scheduled exam requires at least one question and one batch");
    }
  }
  const at = new Date().toISOString();
  await context.env.DB.batch([
    context.env.DB.prepare(
      "UPDATE exams SET status = ?, updated_at = ? WHERE id = ?",
    ).bind(status, at, id),
    auditInsertStatement(context.env.DB, {
      actorUserId: user.id, action: "status_changed", entity: "exam", entityId: id,
      details: { status }, ip: null, at,
    }),
  ]);
  return context.json({ data: await loadExam(context.env.DB, id, true) });
}

async function listExamApprovals(context: Context<AppEnvironment>): Promise<Response> {
  const user = authenticatedUser(context);
  const trainerId = user.role === "teacher" ? user.trainerId : null;
  const result = await context.env.DB.prepare(
    `SELECT e.id, e.title, e.subject, e.scheduled_at AS scheduledAt,
       e.duration_minutes AS durationMinutes,
       COALESCE((SELECT json_group_array(json_object('id', b.id, 'name', b.name))
         FROM exam_batches AS eb INNER JOIN batches AS b ON b.id = eb.batch_id
         WHERE eb.exam_id = e.id), '[]') AS batchesJson,
       COALESCE((SELECT json_group_array(json_object(
         'id', q.id, 'text', q.text, 'options', json(q.options),
         'correctIndex', q.correct_index
       )) FROM exam_questions AS q WHERE q.exam_id = e.id ORDER BY q.position), '[]') AS questionsJson
     FROM exam_approval_requests AS ar
     INNER JOIN exams AS e ON e.id = ar.exam_id
     WHERE ar.status = 'Pending' AND e.archived_at IS NULL
       AND (? = 'admin' OR (
         EXISTS (SELECT 1 FROM exam_batches AS eb
           INNER JOIN batches AS b ON b.id = eb.batch_id
           WHERE eb.exam_id = e.id AND b.trainer_id = ?)
         AND NOT EXISTS (SELECT 1 FROM exam_batches AS eb
           INNER JOIN batches AS b ON b.id = eb.batch_id
           WHERE eb.exam_id = e.id AND (b.trainer_id IS NULL OR b.trainer_id != ?))
       ))
     ORDER BY ar.created_at ASC, e.id ASC
     LIMIT 100`,
  ).bind(user.role, trainerId ?? "", trainerId ?? "").all<{
    id: string;
    title: string;
    subject: string;
    scheduledAt: string;
    durationMinutes: number;
    batchesJson: string;
    questionsJson: string;
  }>();
  if (!result.results) throw new Error("Exam approval query returned no result");
  return context.json({
    data: result.results.map((row) => ({
      id: row.id,
      title: row.title,
      subject: row.subject,
      scheduledAt: row.scheduledAt,
      durationMinutes: row.durationMinutes,
      batches: parseJson<Array<{ id: string; name: string }>>(row.batchesJson, "approval batches"),
      questions: parseJson<Array<{
        id: string; text: string; options: string[]; correctIndex: number;
      }>>(row.questionsJson, "approval questions"),
    })),
  });
}

async function decideExamApproval(context: Context<AppEnvironment>): Promise<Response> {
  const user = authenticatedUser(context);
  const id = idValue.parse(context.req.param("id"));
  const { status, note } = await parseJsonBody(context, approvalSchema);
  const pending = await context.env.DB.prepare(
    `SELECT e.id, e.status, e.archived_at AS archivedAt
     FROM exams AS e INNER JOIN exam_approval_requests AS ar ON ar.exam_id = e.id
     WHERE e.id = ? AND ar.status = 'Pending' LIMIT 1`,
  ).bind(id).first<{ id: string; status: string; archivedAt: string | null }>();
  if (!pending || pending.archivedAt || pending.status !== "Draft") {
    throw new ApiError("NOT_FOUND", "Pending exam approval not found");
  }
  if (user.role === "teacher") {
    const batchRows = await context.env.DB.prepare(
      "SELECT batch_id AS batchId FROM exam_batches WHERE exam_id = ?",
    ).bind(id).all<{ batchId: string }>();
    if (!batchRows.results?.length) throw new ApiError("NOT_FOUND", "Pending exam approval not found");
    await assertBatchIds(context.env.DB, user, batchRows.results.map((row) => row.batchId));
  }
  if (status === "Approved") {
    const counts = await context.env.DB.prepare(
      `SELECT
        (SELECT COUNT(*) FROM exam_questions WHERE exam_id = ?) AS questions,
        (SELECT COUNT(*) FROM exam_batches WHERE exam_id = ?) AS batches`,
    ).bind(id, id).first<{ questions: number; batches: number }>();
    if (!counts) throw new Error("Exam approval requirements query returned no result");
    if (counts.questions < 1 || counts.batches < 1) {
      throw new ApiError("CONFLICT", "An approved exam requires at least one question and one batch");
    }
  }

  const at = new Date().toISOString();
  const statements = [
    context.env.DB.prepare(
      `UPDATE exam_approval_requests
       SET status = ?, decided_by = ?, decision_note = ?, updated_at = ?
       WHERE exam_id = ? AND status = 'Pending'
         AND EXISTS (SELECT 1 FROM exams
           WHERE id = ? AND status = 'Draft' AND archived_at IS NULL)
         AND (? = 'admin' OR (
           EXISTS (SELECT 1 FROM exam_batches AS assigned
             INNER JOIN batches AS assigned_batch ON assigned_batch.id = assigned.batch_id
             WHERE assigned.exam_id = ? AND assigned_batch.trainer_id = ?)
           AND NOT EXISTS (SELECT 1 FROM exam_batches AS unassigned
             INNER JOIN batches AS unassigned_batch ON unassigned_batch.id = unassigned.batch_id
             WHERE unassigned.exam_id = ? AND (
               unassigned_batch.trainer_id IS NULL OR unassigned_batch.trainer_id != ?
             ))
         ))`,
    ).bind(
      status, user.id, note ?? null, at, id, id,
      user.role, id, user.trainerId ?? "", id, user.trainerId ?? "",
    ),
    ...(status === "Approved"
      ? [context.env.DB.prepare(
        `UPDATE exams SET status = 'Scheduled', updated_at = ?
         WHERE id = ? AND status = 'Draft' AND archived_at IS NULL
           AND EXISTS (SELECT 1 FROM exam_approval_requests
             WHERE exam_id = ? AND status = 'Approved' AND decided_by = ? AND updated_at = ?)`,
      ).bind(at, id, id, user.id, at)]
      : []),
    context.env.DB.prepare(
      `INSERT INTO audit_log
       (id, actor_user_id, action, entity, entity_id, details, ip, at, created_at, updated_at)
       SELECT ?, ?, ?, 'exam', ?, ?, ?, ?, ?, ?
       WHERE EXISTS (
         SELECT 1 FROM exam_approval_requests AS ar
         INNER JOIN exams AS e ON e.id = ar.exam_id
         WHERE ar.exam_id = ? AND ar.status = ? AND ar.decided_by = ? AND ar.updated_at = ?
           AND ((ar.status = 'Approved' AND e.status = 'Scheduled')
             OR (ar.status = 'Rejected' AND e.status = 'Draft'))
       )`,
    ).bind(
      prefixedUlid("aud"),
      user.id,
      status === "Approved" ? "exam_approved" : "exam_rejected",
      id,
      JSON.stringify({ status }),
      context.req.header("cf-connecting-ip") ?? null,
      at,
      at,
      at,
      id,
      status,
      user.id,
      at,
    ),
  ];
  const results = await context.env.DB.batch(statements);
  if (results[0]?.meta.changes !== 1) {
    throw new ApiError("CONFLICT", "This exam approval was already decided");
  }
  const examResultIndex = status === "Approved" ? 1 : -1;
  if (examResultIndex >= 0 && results[examResultIndex]?.meta.changes !== 1) {
    throw new Error("Approved exam could not be scheduled");
  }
  const auditResultIndex = status === "Approved" ? 2 : 1;
  if (results[auditResultIndex]?.meta.changes !== 1) {
    throw new Error("Exam approval audit could not be recorded");
  }
  return context.json({ data: { id, status } });
}

async function archiveExam(context: Context<AppEnvironment>): Promise<Response> {
  const user = authenticatedUser(context);
  if (user.role !== "admin") throw new ApiError("NOT_FOUND", "Exam not found");
  const id = idValue.parse(context.req.param("id"));
  const exam = await getExamBase(context.env.DB, id);
  if (!exam || exam.archived_at) throw new ApiError("NOT_FOUND", "Exam not found");
  if (await getApprovalStatus(context.env.DB, id)) {
    throw new ApiError("CONFLICT", "Papers received from Prime cannot be archived here");
  }
  const at = new Date().toISOString();
  await context.env.DB.batch([
    context.env.DB.prepare("UPDATE exams SET archived_at = ?, updated_at = ? WHERE id = ?")
      .bind(at, at, id),
    auditInsertStatement(context.env.DB, {
      actorUserId: user.id, action: "archived", entity: "exam", entityId: id,
      ip: null, at,
    }),
  ]);
  return context.body(null, 204);
}

interface QuestionApiRow {
  id: string;
  position: number;
  text: string;
  options: string;
  correct_index: number;
}

async function startAttempt(context: Context<AppEnvironment>): Promise<Response> {
  const user = authenticatedUser(context);
  if (user.role !== "student" || !user.studentId) {
    throw new ApiError("NOT_FOUND", "Exam not found");
  }
  const examId = idValue.parse(context.req.param("id"));
  const now = new Date();
  const nowIso = now.toISOString();
  const exam = await context.env.DB.prepare(
    `SELECT e.id, e.status, e.scheduled_at, e.closes_at, e.duration_minutes,
        EXISTS(SELECT 1 FROM exam_batches AS eb
          INNER JOIN students AS s ON s.batch_id = eb.batch_id
          WHERE eb.exam_id = e.id AND s.id = ? AND s.status = 'Active') AS in_batch,
        a.id AS attempt_id, a.started_at, a.deadline_at, a.status AS attempt_status
     FROM exams AS e
     LEFT JOIN exam_attempts AS a ON a.exam_id = e.id AND a.student_id = ?
     WHERE e.id = ? AND e.archived_at IS NULL LIMIT 1`,
  ).bind(user.studentId, user.studentId, examId).first<{
    id: string; status: string; scheduled_at: string; closes_at: string | null;
    duration_minutes: number; in_batch: number; attempt_id: string | null;
    started_at: string | null; deadline_at: string | null; attempt_status: string | null;
  }>();
  if (!exam || !exam.in_batch) throw new ApiError("NOT_FOUND", "Exam not found");
  if (exam.attempt_id) {
    if (exam.attempt_status === "InProgress" && exam.deadline_at && exam.deadline_at <= nowIso) {
      await finalizeAttempt(context.env.DB, exam.attempt_id, now);
      throw new ApiError("CONFLICT", "The exam attempt has expired");
    }
    if (exam.attempt_status !== "InProgress") {
      throw new ApiError("CONFLICT", "This exam attempt has already been submitted");
    }
    const questions = await getStudentQuestions(context.env.DB, examId);
    return context.json({
      data: {
        attemptId: exam.attempt_id,
        startedAt: exam.started_at,
        deadlineAt: exam.deadline_at,
        serverTime: nowIso,
        questions,
      },
    });
  }
  if (exam.status !== "Scheduled" || exam.scheduled_at > nowIso
    || (exam.closes_at !== null && exam.closes_at <= nowIso)) {
    throw new ApiError("NOT_FOUND", "Exam is not available");
  }
  const questions = await getStudentQuestions(context.env.DB, examId);
  if (questions.length === 0) throw new ApiError("CONFLICT", "Exam has no questions");
  const deadlineAt = new Date(Math.min(
    now.getTime() + exam.duration_minutes * 60_000,
    exam.closes_at ? Date.parse(exam.closes_at) : Number.POSITIVE_INFINITY,
  )).toISOString();
  const attemptId = prefixedUlid("att");
  try {
    await context.env.DB.batch([
      context.env.DB.prepare(
        `INSERT INTO exam_attempts
         (id, exam_id, student_id, started_at, deadline_at, submitted_at, status,
          score, total, violation_count, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, NULL, 'InProgress', NULL, NULL, 0, ?, ?)`,
      ).bind(attemptId, examId, user.studentId, nowIso, deadlineAt, nowIso, nowIso),
      context.env.DB.prepare(
        `INSERT INTO exam_answers (attempt_id, question_id, selected_index)
         SELECT ?, id, NULL FROM exam_questions WHERE exam_id = ?`,
      ).bind(attemptId, examId),
      auditInsertStatement(context.env.DB, {
        actorUserId: user.id, action: "attempt_started", entity: "exam_attempt",
        entityId: attemptId, details: { examId }, ip: null, at: nowIso,
      }),
    ]);
  } catch (error) {
    if (!(error instanceof Error)
      || !error.message.includes("UNIQUE constraint failed: exam_attempts.exam_id, exam_attempts.student_id")) {
      throw error;
    }
    const existing = await context.env.DB.prepare(
      `SELECT id, started_at, deadline_at, status
       FROM exam_attempts WHERE exam_id = ? AND student_id = ? LIMIT 1`,
    ).bind(examId, user.studentId).first<{
      id: string; started_at: string; deadline_at: string; status: string;
    }>();
    if (!existing || existing.status !== "InProgress") {
      throw new ApiError("CONFLICT", "This exam attempt has already been submitted");
    }
    return context.json({
      data: {
        attemptId: existing.id, startedAt: existing.started_at,
        deadlineAt: existing.deadline_at, serverTime: nowIso, questions,
      },
    });
  }
  return context.json({
    data: { attemptId, startedAt: nowIso, deadlineAt, serverTime: nowIso, questions },
    }, 201);
}

async function getStudentQuestions(database: D1Database, examId: string) {
  const result = await database.prepare(
    `SELECT id, position, text, options FROM exam_questions
     WHERE exam_id = ? ORDER BY position`,
  ).bind(examId).all<QuestionApiRow>();
  if (!result.results) throw new Error("Exam questions query returned no result");
  return result.results.map((question) => ({
    id: question.id,
    position: question.position,
    text: question.text,
    options: parseJson<string[]>(question.options, "options"),
  }));
}

async function verifyStudentAttempt(
  context: Context<AppEnvironment>,
  attemptId: string,
): Promise<{ id: string; exam_id: string; student_id: string; deadline_at: string; status: string }> {
  const user = authenticatedUser(context);
  if (user.role !== "student" || !user.studentId) throw new ApiError("NOT_FOUND", "Attempt not found");
  const row = await context.env.DB.prepare(
    `SELECT id, exam_id, student_id, deadline_at, status
     FROM exam_attempts WHERE id = ? AND student_id = ? LIMIT 1`,
  ).bind(attemptId, user.studentId).first<{
    id: string; exam_id: string; student_id: string; deadline_at: string; status: string;
  }>();
  if (!row) throw new ApiError("NOT_FOUND", "Attempt not found");
  return row;
}

async function validateAnswers(
  database: D1Database,
  examId: string,
  answers: Array<{ questionId: string; selectedIndex: number | null }>,
): Promise<void> {
  if (answers.length === 0) return;
  const invalid = await database.prepare(
    `SELECT json_extract(item.value, '$.questionId') AS questionId
     FROM json_each(?) AS item
     LEFT JOIN exam_questions AS q
       ON q.id = json_extract(item.value, '$.questionId') AND q.exam_id = ?
     WHERE q.id IS NULL
       OR (json_type(item.value, '$.selectedIndex') != 'null'
         AND json_extract(item.value, '$.selectedIndex') >= json_array_length(q.options))
     LIMIT 1`,
  ).bind(JSON.stringify(answers), examId).first<{ questionId: string }>();
  if (invalid) {
    throw new ApiError("VALIDATION_ERROR", "Each answer must reference a question and a valid option");
  }
}

async function upsertAnswers(
  database: D1Database,
  attemptId: string,
  answers: Array<{ questionId: string; selectedIndex: number | null }>,
  allowAlreadySubmitted = false,
): Promise<void> {
  if (answers.length === 0) return;
  const result = await database.prepare(
    `INSERT INTO exam_answers (attempt_id, question_id, selected_index)
     SELECT ?, json_extract(item.value, '$.questionId'),
       json_extract(item.value, '$.selectedIndex')
     FROM json_each(?) AS item
     WHERE EXISTS (
       SELECT 1 FROM exam_attempts WHERE id = ? AND status = 'InProgress'
     )
     ON CONFLICT(attempt_id, question_id)
     DO UPDATE SET selected_index = excluded.selected_index`,
  ).bind(attemptId, JSON.stringify(answers), attemptId).run();
  if (result.meta.changes === 0) {
    const attempt = await getAttempt(database, attemptId);
    if ((!attempt || attempt.status !== "InProgress") && !allowAlreadySubmitted) {
      throw new ApiError("CONFLICT", "The exam attempt is already submitted");
    }
  }
}

async function saveAttemptAnswers(context: Context<AppEnvironment>): Promise<Response> {
  const attemptId = idValue.parse(context.req.param("id"));
  const { answers } = await parseJsonBody(context, answersSchema);
  const attempt = await verifyStudentAttempt(context, attemptId);
  const user = authenticatedUser(context);
  const now = new Date();
  if (attempt.status === "InProgress" && attempt.deadline_at <= now.toISOString()) {
    await finalizeAttempt(context.env.DB, attemptId, now, user.id);
    throw new ApiError("CONFLICT", "The exam attempt deadline has passed");
  }
  if (attempt.status !== "InProgress") throw new ApiError("CONFLICT", "The exam attempt is already submitted");
  await validateAnswers(context.env.DB, attempt.exam_id, answers);
  await upsertAnswers(context.env.DB, attemptId, answers);
  return context.json({ data: { saved: true } });
}

async function submitAttempt(context: Context<AppEnvironment>): Promise<Response> {
  const attemptId = idValue.parse(context.req.param("id"));
  const values = await parseJsonBody(context, submitSchema);
  const attempt = await verifyStudentAttempt(context, attemptId);
  const user = authenticatedUser(context);
  if (attempt.status !== "InProgress") {
    const stored = await getAttempt(context.env.DB, attemptId);
    return context.json({ data: await studentAttemptDto(context.env.DB, stored!, new Date()) });
  }
  if (values.answers) {
    await validateAnswers(context.env.DB, attempt.exam_id, values.answers);
    await upsertAnswers(context.env.DB, attemptId, values.answers, true);
  }
  const stored = await finalizeAttempt(
    context.env.DB,
    attemptId,
    new Date(),
    user.id,
    values.violationCount,
  );
  return context.json({ data: await studentAttemptDto(context.env.DB, stored!, new Date()) });
}

async function studentAttemptDto(
  database: D1Database,
  attempt: NonNullable<Awaited<ReturnType<typeof getAttempt>>>,
  now: Date,
) {
  const published = await database.prepare(
    `SELECT score, total, percentage, rank, percentile, label
     FROM results WHERE attempt_id = ? AND published_at IS NOT NULL LIMIT 1`,
  ).bind(attempt.id).first<Record<string, number | string>>();
  return {
    attemptId: attempt.id,
    status: attempt.status,
    startedAt: (await database.prepare(
      "SELECT started_at FROM exam_attempts WHERE id = ?",
    ).bind(attempt.id).first<{ started_at: string }>())?.started_at,
    deadlineAt: attempt.deadline_at,
    submittedAt: attempt.submitted_at,
    serverTime: now.toISOString(),
    ...(published ? { result: published } : {}),
  };
}

async function readAttempt(context: Context<AppEnvironment>): Promise<Response> {
  const id = idValue.parse(context.req.param("id"));
  const attempt = await verifyStudentAttempt(context, id);
  const user = authenticatedUser(context);
  const now = new Date();
  if (attempt.status === "InProgress" && attempt.deadline_at <= now.toISOString()) {
    await finalizeAttempt(context.env.DB, id, now, user.id);
  }
  const stored = await getAttempt(context.env.DB, id);
  if (!stored) throw new ApiError("NOT_FOUND", "Attempt not found");
  const [attemptData, answerRows] = await Promise.all([
    studentAttemptDto(context.env.DB, stored, now),
    context.env.DB.prepare(
      `SELECT q.id, q.position, q.text, q.options, a.selected_index AS selectedIndex
       FROM exam_questions AS q
       LEFT JOIN exam_answers AS a ON a.question_id = q.id AND a.attempt_id = ?
       WHERE q.exam_id = (SELECT exam_id FROM exam_attempts WHERE id = ?)
       ORDER BY q.position`,
    ).bind(id, id).all<{
      id: string; position: number; text: string; options: string; selectedIndex: number | null;
    }>(),
  ]);
  if (!answerRows.results) throw new Error("Attempt answer query returned no result");
  return context.json({
    data: {
      ...attemptData,
      questions: answerRows.results.map((question) => ({
        id: question.id,
        position: question.position,
        text: question.text,
        options: parseJson<string[]>(question.options, "options"),
      })),
      answers: answerRows.results
        .filter((question) => question.selectedIndex !== null)
        .map((question) => ({ questionId: question.id, selectedIndex: question.selectedIndex })),
    },
  });
}

async function examAttempts(context: Context<AppEnvironment>): Promise<Response> {
  const user = authenticatedUser(context);
  const id = idValue.parse(context.req.param("id"));
  await assertExamManager(context.env.DB, user, id);
  const page = pageSchema.parse(context.req.query());
  await finalizeAllOverdueAttempts(context.env.DB, new Date(), undefined, id);
  const count = await context.env.DB.prepare(
    `SELECT COUNT(*) AS total FROM students AS s
     INNER JOIN exam_batches AS eb ON eb.batch_id = s.batch_id
     WHERE eb.exam_id = ? AND s.status = 'Active' AND s.archived_at IS NULL`,
  ).bind(id).first<{ total: number }>();
  if (!count) throw new Error("Exam roster count query returned no result");
  const rows = await context.env.DB.prepare(
    `SELECT s.id AS studentId, s.name AS studentName, s.prn,
      s.batch_id AS batchId, b.name AS batchName,
      a.id AS attemptId, a.status AS attemptStatus, a.started_at AS startedAt,
      a.submitted_at AS submittedAt, a.score, a.total, a.violation_count AS violationCount
     FROM students AS s
     INNER JOIN exam_batches AS eb ON eb.batch_id = s.batch_id
     INNER JOIN batches AS b ON b.id = s.batch_id
     LEFT JOIN exam_attempts AS a ON a.exam_id = eb.exam_id AND a.student_id = s.id
     WHERE eb.exam_id = ? AND s.status = 'Active' AND s.archived_at IS NULL
     ORDER BY s.name COLLATE NOCASE, s.id LIMIT ? OFFSET ?`,
  ).bind(id, page.pageSize, (page.page - 1) * page.pageSize)
    .all<Record<string, unknown>>();
  if (!rows.results) throw new Error("Exam roster query returned no result");
  return context.json({
    data: rows.results,
    meta: { total: count.total, page: page.page, pageSize: page.pageSize },
  });
}

async function resetAttempt(context: Context<AppEnvironment>): Promise<Response> {
  const user = authenticatedUser(context);
  if (user.role !== "admin") throw new ApiError("NOT_FOUND", "Attempt not found");
  const id = idValue.parse(context.req.param("id"));
  const attempt = await getAttempt(context.env.DB, id);
  if (!attempt) throw new ApiError("NOT_FOUND", "Attempt not found");
  const at = new Date().toISOString();
  await context.env.DB.batch([
    context.env.DB.prepare("DELETE FROM exam_attempts WHERE id = ?").bind(id),
    context.env.DB.prepare(
      `WITH ranked AS (
         SELECT id,
           RANK() OVER (ORDER BY score DESC) AS computed_rank,
           ROUND(
             100.0 * (SELECT COUNT(*) FROM results AS lower_result
               WHERE lower_result.exam_id = current.exam_id
                 AND lower_result.score < current.score)
             / COUNT(*) OVER (), 1
           ) AS computed_percentile
         FROM results AS current WHERE exam_id = ?
       )
       UPDATE results
       SET rank = (SELECT computed_rank FROM ranked WHERE ranked.id = results.id),
           percentile = (SELECT computed_percentile FROM ranked WHERE ranked.id = results.id),
           updated_at = ?
       WHERE exam_id = ?`,
    ).bind(attempt.exam_id, at, attempt.exam_id),
    auditInsertStatement(context.env.DB, {
      actorUserId: user.id, action: "attempt_reset", entity: "exam_attempt", entityId: id,
      details: { examId: attempt.exam_id }, ip: null, at,
    }),
  ]);
  return context.body(null, 204);
}

async function parseJsonBody<T extends z.ZodType>(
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

export function registerExamRoutes(app: Hono<AppEnvironment>): void {
  app.get("/api/v1/exams", requireAuth, listExams);
  app.post("/api/v1/exams", requireRole("admin"), (context) => saveExam(context, true));
  app.get("/api/v1/exams/approval-queue", requireRole("admin", "teacher"), listExamApprovals);
  app.post("/api/v1/exams/:id/approval", requireRole("admin", "teacher"), decideExamApproval);
  app.get("/api/v1/exams/:id/attempts", requireAuth, examAttempts);
  app.put("/api/v1/exams/:id/questions", requireAuth, async (context) => {
    const user = authenticatedUser(context);
    if (!["admin", "teacher"].includes(user.role)) throw new ApiError("NOT_FOUND", "Exam not found");
    return replaceQuestions(context);
  });
  app.post("/api/v1/exams/:id/status", requireAuth, async (context) => {
    const user = authenticatedUser(context);
    if (!["admin", "teacher"].includes(user.role)) throw new ApiError("NOT_FOUND", "Exam not found");
    return changeExamStatus(context);
  });
  app.post("/api/v1/exams/:id/start", requireAuth, startAttempt);
  app.get("/api/v1/exams/:id", requireAuth, readExam);
  app.put("/api/v1/exams/:id", requireAuth, async (context) => {
    const user = authenticatedUser(context);
    if (!["admin", "teacher"].includes(user.role)) throw new ApiError("NOT_FOUND", "Exam not found");
    return saveExam(context, false);
  });
  app.delete("/api/v1/exams/:id", requireAuth, archiveExam);
  app.put("/api/v1/attempts/:id/answers", requireAuth, saveAttemptAnswers);
  app.post("/api/v1/attempts/:id/submit", requireAuth, submitAttempt);
  app.get("/api/v1/attempts/:id", requireAuth, readAttempt);
  app.delete("/api/v1/attempts/:id", requireAuth, resetAttempt);
}
