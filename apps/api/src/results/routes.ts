import { z } from "zod";
import type { Context, Hono } from "hono";
import type { AppEnvironment, AuthenticatedUser } from "../bindings.js";
import { auditInsertStatement } from "../audit.js";
import { authenticatedUser, requireAuth } from "../auth.js";
import { ApiError } from "../errors.js";
import { assertExamManager } from "../exams/routes.js";

const idValue = z.string().trim().min(1).max(64);
const resultsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(1_000_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  examId: idValue.optional(),
  batchId: idValue.optional(),
  studentId: idValue.optional(),
  sort: z.string().trim().max(48).optional(),
}).strict();

interface ResultRow {
  id: string;
  examId: string;
  studentId: string;
  studentName: string;
  prn: string;
  batchId: string | null;
  batchName: string | null;
  examTitle: string;
  subject: string;
  score: number;
  total: number;
  percentage: number;
  rank: number;
  percentile: number;
  label: string;
  publishedAt: string | null;
  createdAt: string;
}

function scope(user: AuthenticatedUser): { sql: string; bindings: string[] } {
  if (user.role === "admin") return { sql: "1 = 1", bindings: [] };
  if (user.role === "teacher") {
    if (!user.trainerId) {
      return {
        sql: `EXISTS (
          SELECT 1 FROM exams AS owned WHERE owned.id = r.exam_id AND owned.created_by = ?
        ) AND NOT EXISTS (
          SELECT 1 FROM exam_batches AS eb WHERE eb.exam_id = r.exam_id
        )`,
        bindings: [user.id],
      };
    }
    return {
      sql: `EXISTS (
        SELECT 1 FROM exams AS owned WHERE owned.id = r.exam_id AND owned.created_by = ?
      ) AND NOT EXISTS (
        SELECT 1 FROM exam_batches AS eb
        INNER JOIN batches AS b ON b.id = eb.batch_id
        WHERE eb.exam_id = r.exam_id AND b.trainer_id != ?
      )`,
      bindings: [user.id, user.trainerId],
    };
  }
  return user.studentId
    ? { sql: "r.student_id = ? AND r.published_at IS NOT NULL", bindings: [user.studentId] }
    : { sql: "0 = 1", bindings: [] };
}

function sortExpression(value?: string): string {
  if (!value) return "e.scheduled_at DESC, s.name COLLATE NOCASE ASC, r.id ASC";
  const match = /^([a-zA-Z]+):(asc|desc)$/i.exec(value);
  if (!match) throw new ApiError("VALIDATION_ERROR", "Sort must use field:asc or field:desc");
  const columns: Record<string, string> = {
    studentName: "s.name",
    prn: "s.prn",
    examTitle: "e.title",
    batchName: "b.name",
    score: "r.score",
    percentage: "r.percentage",
    rank: "r.rank",
    percentile: "r.percentile",
    publishedAt: "r.published_at",
  };
  const column = columns[match[1]!];
  if (!column) throw new ApiError("VALIDATION_ERROR", "Sort field is not allowed");
  return `${column} ${match[2]!.toUpperCase()}, r.id ASC`;
}

const resultFields = `r.id, r.exam_id AS examId, r.student_id AS studentId,
  s.name AS studentName, s.prn, s.batch_id AS batchId, b.name AS batchName,
  e.title AS examTitle, e.subject, r.score, r.total, r.percentage, r.rank,
  r.percentile, r.label, r.published_at AS publishedAt, r.created_at AS createdAt`;
const resultFrom = `FROM results AS r
  INNER JOIN students AS s ON s.id = r.student_id
  INNER JOIN exams AS e ON e.id = r.exam_id
  LEFT JOIN batches AS b ON b.id = s.batch_id`;

async function listResults(context: Context<AppEnvironment>): Promise<Response> {
  const query = resultsQuerySchema.parse(context.req.query());
  const user = authenticatedUser(context);
  const access = scope(user);
  const predicates = [access.sql];
  const bindings: (string | number)[] = [...access.bindings];
  if (query.examId) {
    predicates.push("r.exam_id = ?");
    bindings.push(query.examId);
  }
  if (query.batchId) {
    predicates.push(`EXISTS (
      SELECT 1 FROM exam_batches AS eb
      WHERE eb.exam_id = r.exam_id AND eb.batch_id = ?
    ) AND s.batch_id = ?`);
    bindings.push(query.batchId, query.batchId);
  }
  if (query.studentId) {
    predicates.push("r.student_id = ?");
    bindings.push(query.studentId);
  }
  const where = predicates.join(" AND ");
  const offset = (query.page - 1) * query.pageSize;
  const [count, rows] = await Promise.all([
    context.env.DB.prepare(
      `SELECT COUNT(*) AS total ${resultFrom} WHERE ${where}`,
    ).bind(...bindings).first<{ total: number }>(),
    context.env.DB.prepare(
      `SELECT ${resultFields} ${resultFrom} WHERE ${where}
       ORDER BY ${sortExpression(query.sort)} LIMIT ? OFFSET ?`,
    ).bind(...bindings, query.pageSize, offset).all<ResultRow>(),
  ]);
  if (!count || !rows.results) throw new Error("Result list query returned incomplete results");
  return context.json({
    data: rows.results,
    meta: { total: count.total, page: query.page, pageSize: query.pageSize },
  });
}

async function readResult(context: Context<AppEnvironment>): Promise<Response> {
  const user = authenticatedUser(context);
  const id = idValue.parse(context.req.param("id"));
  const access = scope(user);
  const row = await context.env.DB.prepare(
    `SELECT ${resultFields} ${resultFrom}
     WHERE r.id = ? AND ${access.sql} LIMIT 1`,
  ).bind(id, ...access.bindings).first<ResultRow>();
  if (!row) throw new ApiError("NOT_FOUND", "Result not found");
  return context.json({ data: row });
}

async function changePublication(
  context: Context<AppEnvironment>,
  published: boolean,
): Promise<Response> {
  const user = authenticatedUser(context);
  if (user.role !== "admin" && user.role !== "teacher") {
    throw new ApiError("NOT_FOUND", "Exam not found");
  }
  const id = idValue.parse(context.req.param("id"));
  await assertExamManager(context.env.DB, user, id);
  const at = new Date().toISOString();
  await context.env.DB.batch([
    context.env.DB.prepare(
      "UPDATE results SET published_at = ?, updated_at = ? WHERE exam_id = ?",
    ).bind(published ? at : null, at, id),
    auditInsertStatement(context.env.DB, {
      actorUserId: user.id,
      action: published ? "results_published" : "results_unpublished",
      entity: "exam",
      entityId: id,
      ip: null,
      at,
    }),
  ]);
  return context.json({ data: { examId: id, published, updatedAt: at } });
}

export function registerResultRoutes(app: Hono<AppEnvironment>): void {
  app.get("/api/v1/results", requireAuth, listResults);
  app.get("/api/v1/results/:id", requireAuth, readResult);
  app.post("/api/v1/exams/:id/results/publish", requireAuth, (context) =>
    changePublication(context, true));
  app.post("/api/v1/exams/:id/results/unpublish", requireAuth, (context) =>
    changePublication(context, false));
}
