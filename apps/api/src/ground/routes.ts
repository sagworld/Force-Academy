import { z } from "zod";
import type { Context, Hono } from "hono";
import { analyzeGroundLog, type GroundAnalysis, type GroundAnalysisTargets, type GroundPeerBaselines } from "../../../../shared/ground-analysis.js";
import { istDateKey } from "../../../../shared/dates.js";
import { prefixedUlid } from "../../../../shared/ids.js";
import type { AppEnvironment, AuthenticatedUser } from "../bindings.js";
import { auditInsertStatement } from "../audit.js";
import { authenticatedUser, requireAuth } from "../auth.js";
import { ApiError } from "../errors.js";

const idValue = z.string().trim().min(1).max(64);
const isoDate = z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => {
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
});
const pageFields = {
  page: z.coerce.number().int().min(1).max(1_000_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
};
const listQuerySchema = z.object({
  ...pageFields,
  date: isoDate.optional(),
  from: isoDate.optional(),
  to: isoDate.optional(),
  batchId: idValue.optional(),
  studentId: idValue.optional(),
  sort: z.string().trim().max(64).optional(),
}).strict();
const compareQuerySchema = z.object({ batchId: idValue, date: isoDate }).strict();
const runSchema = z.object({
  id: idValue,
  distanceMeters: z.number().int().min(1).max(10_000),
  timeSeconds: z.number().positive().max(36_000),
}).strict();
const shotPutSchema = z.object({
  id: idValue,
  distanceMeters: z.number().positive().max(100),
}).strict();
const otherSchema = z.object({
  id: idValue,
  name: z.string().trim().min(1).max(80),
  details: z.string().trim().max(500),
}).strict();
const logSchema = z.object({
  studentId: idValue,
  date: isoDate,
  runs: z.array(runSchema).max(20),
  shotPut: z.array(shotPutSchema).max(20),
  other: z.array(otherSchema).max(10),
  notes: z.string().trim().max(1000).nullable(),
}).strict();
const targetsSchema = z.object({
  run100mMaxSeconds: z.number().positive().nullable(),
  run1600mMaxSeconds: z.number().positive().nullable(),
  shotPutMinMeters: z.number().positive().nullable(),
}).strict();

interface GroundRow {
  id: string;
  studentId: string;
  studentName: string;
  batchId: string;
  batchName: string;
  date: string;
  runs: string;
  shotPut: string;
  other: string;
  notes: string | null;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

interface TargetRow {
  run100mMaxSeconds: number | null;
  run1600mMaxSeconds: number | null;
  shotPutMinMeters: number | null;
}

interface RunBaselineRow {
  batchId: string;
  date: string;
  distanceMeters: number;
  average: number;
}

interface ShotBaselineRow {
  batchId: string;
  date: string;
  average: number;
}

interface PeerIndex {
  runs: Map<string, number>;
  shotPut: Map<string, number>;
}

const logSelect = `gl.id, gl.student_id AS studentId, s.name AS studentName,
  gl.batch_id AS batchId, b.name AS batchName, gl.date,
  gl.runs, gl.shot_put AS shotPut, gl.other, gl.notes,
  gl.created_by AS createdBy, gl.created_at AS createdAt, gl.updated_at AS updatedAt`;
const logFrom = `ground_logs AS gl
  INNER JOIN students AS s ON s.id = gl.student_id
  INNER JOIN batches AS b ON b.id = gl.batch_id`;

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

function scopeForLogs(user: AuthenticatedUser): { sql: string; bindings: string[] } {
  if (user.role === "admin") return { sql: "1 = 1", bindings: [] };
  if (user.role === "teacher") {
    return user.trainerId
      ? {
        sql: `gl.batch_id IN (
          SELECT id FROM batches WHERE trainer_id = ? AND archived_at IS NULL
        )`,
        bindings: [user.trainerId],
      }
      : { sql: "0 = 1", bindings: [] };
  }
  return user.studentId
    ? { sql: "gl.student_id = ?", bindings: [user.studentId] }
    : { sql: "0 = 1", bindings: [] };
}

function parseSort(value?: string): string {
  if (!value) return "gl.date DESC, gl.updated_at DESC";
  const match = /^([a-zA-Z]+):(asc|desc)$/i.exec(value);
  if (!match) throw new ApiError("VALIDATION_ERROR", "Sort must use field:asc or field:desc");
  const columns: Record<string, string> = {
    date: "gl.date",
    studentName: "s.name",
    batchName: "b.name",
    createdAt: "gl.created_at",
    updatedAt: "gl.updated_at",
  };
  const column = columns[match[1]!];
  if (!column) throw new ApiError("VALIDATION_ERROR", "Sort field is not allowed");
  return `${column} ${match[2]!.toUpperCase()}, gl.id ASC`;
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

function checkWriteDate(date: string, user: AuthenticatedUser, timeZone: string): void {
  const today = istDateKey(new Date(), timeZone);
  if (date > today) throw new ApiError("VALIDATION_ERROR", "Training logs cannot use a future date");
  if (user.role === "teacher" && date < addDays(today, -7)) {
    throw new ApiError("FORBIDDEN", "Teachers may edit training logs only within the last 7 days");
  }
}

async function getTargets(database: D1Database): Promise<TargetRow> {
  const row = await database.prepare(
    `SELECT run100m_max_s AS run100mMaxSeconds,
      run1600m_max_s AS run1600mMaxSeconds,
      shot_put_min_m AS shotPutMinMeters
     FROM ground_targets WHERE id = 1`,
  ).first<TargetRow>();
  if (!row) throw new Error("Ground targets seed row is missing");
  return row;
}

async function getPeers(database: D1Database): Promise<PeerIndex> {
  const [runs, shotPut] = await Promise.all([
    database.prepare(
      `WITH student_averages AS (
         SELECT gl.batch_id AS batchId, gl.date, gl.student_id AS studentId,
           CAST(json_extract(item.value, '$.distanceMeters') AS REAL) AS distanceMeters,
           AVG(CAST(json_extract(item.value, '$.timeSeconds') AS REAL)) AS average
         FROM ground_logs AS gl, json_each(gl.runs) AS item
         WHERE CAST(json_extract(item.value, '$.distanceMeters') AS REAL) > 0
           AND CAST(json_extract(item.value, '$.timeSeconds') AS REAL) > 0
         GROUP BY gl.batch_id, gl.date, gl.student_id, distanceMeters
       )
       SELECT batchId, date, distanceMeters, AVG(average) AS average
       FROM student_averages GROUP BY batchId, date, distanceMeters`,
    ).all<RunBaselineRow>(),
    database.prepare(
      `WITH student_averages AS (
         SELECT gl.batch_id AS batchId, gl.date, gl.student_id AS studentId,
           AVG(CAST(json_extract(item.value, '$.distanceMeters') AS REAL)) AS average
         FROM ground_logs AS gl, json_each(gl.shot_put) AS item
         WHERE CAST(json_extract(item.value, '$.distanceMeters') AS REAL) > 0
         GROUP BY gl.batch_id, gl.date, gl.student_id
       )
       SELECT batchId, date, AVG(average) AS average
       FROM student_averages GROUP BY batchId, date`,
    ).all<ShotBaselineRow>(),
  ]);
  if (!runs.results || !shotPut.results) throw new Error("Ground peer baseline query returned incomplete results");
  return {
    runs: new Map(runs.results.map((row) => [
      `${row.batchId}|${row.date}|${row.distanceMeters}`,
      row.average,
    ])),
    shotPut: new Map(shotPut.results.map((row) => [`${row.batchId}|${row.date}`, row.average])),
  };
}

function decodeArray<T>(value: string): T[] {
  const result: unknown = JSON.parse(value);
  if (!Array.isArray(result)) throw new Error("Ground log JSON column is not an array");
  return result as T[];
}

function logAnalysis(row: GroundRow, targets: GroundAnalysisTargets, peers: PeerIndex): GroundAnalysis {
  const runPeers: Record<string, number> = {};
  const runs = decodeArray<{ distanceMeters: number; timeSeconds: number }>(row.runs);
  for (const run of runs) {
    const average = peers.runs.get(`${row.batchId}|${row.date}|${run.distanceMeters}`);
    if (average !== undefined) runPeers[String(run.distanceMeters)] = average;
  }
  return analyzeGroundLog(
    {
      runs,
      shotPut: decodeArray<{ distanceMeters: number }>(row.shotPut),
    },
    targets,
    {
      runs: runPeers,
      shotPut: peers.shotPut.get(`${row.batchId}|${row.date}`) ?? null,
    },
  );
}

function logDto(row: GroundRow, analysis: GroundAnalysis) {
  return {
    ...row,
    runs: decodeArray(row.runs),
    shotPut: decodeArray(row.shotPut),
    other: decodeArray(row.other),
    analysis,
  };
}

async function assertBatchAccess(
  database: D1Database,
  user: AuthenticatedUser,
  batchId: string,
): Promise<void> {
  const batch = user.role === "teacher"
    ? await database.prepare(
      `SELECT id FROM batches
       WHERE id = ? AND trainer_id = ? AND archived_at IS NULL`,
    ).bind(batchId, user.trainerId).first<{ id: string }>()
    : await database.prepare(
      "SELECT id FROM batches WHERE id = ? AND archived_at IS NULL",
    ).bind(batchId).first<{ id: string }>();
  if (!batch) throw new ApiError("NOT_FOUND", "Batch not found");
}

function targetDto(row: TargetRow) {
  return {
    run100mMaxSeconds: row.run100mMaxSeconds,
    run1600mMaxSeconds: row.run1600mMaxSeconds,
    shotPutMinMeters: row.shotPutMinMeters,
  };
}

async function listLogs(context: Context<AppEnvironment>): Promise<Response> {
  const query = listQuerySchema.parse(context.req.query());
  validateDateRange(query.from, query.to);
  const user = authenticatedUser(context);
  const scope = scopeForLogs(user);
  const predicates = [scope.sql];
  const bindings: (string | number)[] = [...scope.bindings];
  if (query.date) {
    predicates.push("gl.date = ?");
    bindings.push(query.date);
  }
  if (query.from) {
    predicates.push("gl.date >= ?");
    bindings.push(query.from);
  }
  if (query.to) {
    predicates.push("gl.date <= ?");
    bindings.push(query.to);
  }
  if (query.batchId) {
    if (user.role === "teacher") await assertBatchAccess(context.env.DB, user, query.batchId);
    if (user.role === "student") {
      const membership = await context.env.DB.prepare(
        "SELECT batch_id AS batchId FROM students WHERE id = ? AND status = 'Active' AND archived_at IS NULL",
      ).bind(user.studentId).first<{ batchId: string | null }>();
      if (!membership || membership.batchId !== query.batchId) {
        throw new ApiError("NOT_FOUND", "Batch not found");
      }
    }
    predicates.push("gl.batch_id = ?");
    bindings.push(query.batchId);
  }
  if (query.studentId) {
    if (user.role === "student" && query.studentId !== user.studentId) {
      throw new ApiError("NOT_FOUND", "Student not found");
    }
    if (user.role === "teacher") {
      const student = await context.env.DB.prepare(
        `SELECT id FROM students
         WHERE id = ? AND batch_id IN (
           SELECT id FROM batches WHERE trainer_id = ? AND archived_at IS NULL
         )`,
      ).bind(query.studentId, user.trainerId).first<{ id: string }>();
      if (!student) throw new ApiError("NOT_FOUND", "Student not found");
    }
    predicates.push("gl.student_id = ?");
    bindings.push(query.studentId);
  }
  const where = predicates.join(" AND ");
  const offset = (query.page - 1) * query.pageSize;
  const [count, records, targets] = await Promise.all([
    context.env.DB.prepare(`SELECT COUNT(*) AS total FROM ${logFrom} WHERE ${where}`)
      .bind(...bindings).first<{ total: number }>(),
    context.env.DB.prepare(
      `SELECT ${logSelect} FROM ${logFrom}
       WHERE ${where} ORDER BY ${parseSort(query.sort)} LIMIT ? OFFSET ?`,
    ).bind(...bindings, query.pageSize, offset).all<GroundRow>(),
    getTargets(context.env.DB),
  ]);
  if (!count || !records.results) throw new Error("Ground log list query returned incomplete results");
  const peers = await getPeers(context.env.DB);
  return context.json({
    data: records.results.map((row) => logDto(row, logAnalysis(row, targets, peers))),
    meta: { total: count.total, page: query.page, pageSize: query.pageSize },
  });
}

async function readLog(context: Context<AppEnvironment>): Promise<Response> {
  const id = idValue.parse(context.req.param("id"));
  const user = authenticatedUser(context);
  const scope = scopeForLogs(user);
  const [row, targets] = await Promise.all([
    context.env.DB.prepare(
      `SELECT ${logSelect} FROM ${logFrom}
       WHERE gl.id = ? AND ${scope.sql} LIMIT 1`,
    ).bind(id, ...scope.bindings).first<GroundRow>(),
    getTargets(context.env.DB),
  ]);
  if (!row) throw new ApiError("NOT_FOUND", "Ground log not found");
  const peers = await getPeers(context.env.DB);
  return context.json({ data: logDto(row, logAnalysis(row, targets, peers)) });
}

async function saveLog(context: Context<AppEnvironment>): Promise<Response> {
  const user = authenticatedUser(context);
  if (user.role === "student") throw new ApiError("FORBIDDEN", "Students cannot manage ground logs");
  const input = await parseBody(context, logSchema);
  checkWriteDate(input.date, user, context.env.TIMEZONE);
  const student = await context.env.DB.prepare(
    `SELECT s.id, s.batch_id AS batchId FROM students AS s
     WHERE s.id = ? AND s.status = 'Active' AND s.archived_at IS NULL`,
  ).bind(input.studentId).first<{ id: string; batchId: string | null }>();
  if (!student || !student.batchId) throw new ApiError("NOT_FOUND", "Active student not found");
  if (user.role === "teacher") {
    const assigned = await context.env.DB.prepare(
      `SELECT id FROM batches
       WHERE id = ? AND trainer_id = ? AND archived_at IS NULL`,
    ).bind(student.batchId, user.trainerId).first<{ id: string }>();
    if (!assigned) throw new ApiError("NOT_FOUND", "Student not found");
  }
  const at = new Date().toISOString();
  const id = prefixedUlid("grd", Date.now());
  const statements = [
    context.env.DB.prepare(
      `INSERT INTO ground_logs
       (id, student_id, batch_id, date, runs, shot_put, other, notes,
        created_by, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(student_id, date) DO UPDATE SET
         batch_id = excluded.batch_id, runs = excluded.runs,
         shot_put = excluded.shot_put, other = excluded.other,
         notes = excluded.notes, created_by = excluded.created_by,
         updated_at = excluded.updated_at`,
    ).bind(
      id, input.studentId, student.batchId, input.date,
      JSON.stringify(input.runs), JSON.stringify(input.shotPut), JSON.stringify(input.other),
      input.notes, user.id, at, at,
    ),
    auditInsertStatement(context.env.DB, {
      actorUserId: user.id,
      action: "ground_log_saved",
      entity: "ground_log",
      entityId: id,
      details: { batchId: student.batchId, date: input.date },
      ip: requestIp(context),
      at,
    }),
  ];
  await context.env.DB.batch(statements);
  const row = await context.env.DB.prepare(
    `SELECT ${logSelect} FROM ${logFrom}
     WHERE gl.student_id = ? AND gl.date = ? LIMIT 1`,
  ).bind(input.studentId, input.date).first<GroundRow>();
  if (!row) throw new Error("Saved ground log could not be loaded");
  const [targets, peers] = await Promise.all([getTargets(context.env.DB), getPeers(context.env.DB)]);
  return context.json({ data: logDto(row, logAnalysis(row, targets, peers)) });
}

async function deleteLog(context: Context<AppEnvironment>): Promise<Response> {
  const user = authenticatedUser(context);
  if (user.role !== "admin") throw new ApiError("FORBIDDEN", "Only admins can delete ground logs");
  const id = idValue.parse(context.req.param("id"));
  const existing = await context.env.DB.prepare(
    "SELECT batch_id AS batchId, date FROM ground_logs WHERE id = ?",
  ).bind(id).first<{ batchId: string; date: string }>();
  if (!existing) throw new ApiError("NOT_FOUND", "Ground log not found");
  const at = new Date().toISOString();
  await context.env.DB.batch([
    context.env.DB.prepare("DELETE FROM ground_logs WHERE id = ?").bind(id),
    auditInsertStatement(context.env.DB, {
      actorUserId: user.id,
      action: "ground_log_deleted",
      entity: "ground_log",
      entityId: id,
      details: { batchId: existing.batchId, date: existing.date },
      ip: requestIp(context),
      at,
    }),
  ]);
  return context.body(null, 204);
}

async function compareLogs(context: Context<AppEnvironment>): Promise<Response> {
  const query = compareQuerySchema.parse(context.req.query());
  const user = authenticatedUser(context);
  if (user.role === "student") throw new ApiError("NOT_FOUND", "Batch not found");
  await assertBatchAccess(context.env.DB, user, query.batchId);
  const [roster, targets] = await Promise.all([
    context.env.DB.prepare(
      `SELECT s.id AS studentId, s.name AS studentName, b.id AS batchId, b.name AS batchName,
        gl.id, gl.date, gl.runs, gl.shot_put AS shotPut, gl.other, gl.notes,
        gl.created_by AS createdBy, gl.created_at AS createdAt, gl.updated_at AS updatedAt
       FROM students AS s
       INNER JOIN batches AS b ON b.id = s.batch_id
       LEFT JOIN ground_logs AS gl ON gl.student_id = s.id AND gl.date = ?
       WHERE s.batch_id = ? AND s.status = 'Active' AND s.archived_at IS NULL
       ORDER BY s.name COLLATE NOCASE, s.id`,
    ).bind(query.date, query.batchId).all<GroundRow>(),
    getTargets(context.env.DB),
  ]);
  if (!roster.results) throw new Error("Ground roster query returned incomplete results");
  const peers = await getPeers(context.env.DB);
  const data = roster.results.map((row) => {
    if (!row.id) {
      return {
        studentId: row.studentId,
        studentName: row.studentName,
        batchId: row.batchId,
        batchName: row.batchName,
        log: null,
        analysis: "No submission" as const,
      };
    }
    return {
      studentId: row.studentId,
      studentName: row.studentName,
      batchId: row.batchId,
      batchName: row.batchName,
      log: logDto(row, logAnalysis(row, targets, peers)),
      analysis: logAnalysis(row, targets, peers),
    };
  });
  return context.json({ data });
}

async function readTargets(context: Context<AppEnvironment>): Promise<Response> {
  return context.json({ data: targetDto(await getTargets(context.env.DB)) });
}

async function saveTargets(context: Context<AppEnvironment>): Promise<Response> {
  const user = authenticatedUser(context);
  if (user.role === "student") throw new ApiError("FORBIDDEN", "Students cannot update ground targets");
  const input = await parseBody(context, targetsSchema);
  const at = new Date().toISOString();
  await context.env.DB.batch([
    context.env.DB.prepare(
      `UPDATE ground_targets SET run100m_max_s = ?, run1600m_max_s = ?,
        shot_put_min_m = ?, updated_by = ?, updated_at = ? WHERE id = 1`,
    ).bind(input.run100mMaxSeconds, input.run1600mMaxSeconds, input.shotPutMinMeters, user.id, at),
    auditInsertStatement(context.env.DB, {
      actorUserId: user.id,
      action: "ground_targets_updated",
      entity: "ground_targets",
      entityId: "1",
      details: {},
      ip: requestIp(context),
      at,
    }),
  ]);
  return context.json({ data: targetDto(input) });
}

export function registerGroundRoutes(app: Hono<AppEnvironment>): void {
  app.get("/api/v1/ground/logs", requireAuth, listLogs);
  app.get("/api/v1/ground/logs/compare", requireAuth, compareLogs);
  app.get("/api/v1/ground/logs/:id", requireAuth, readLog);
  app.put("/api/v1/ground/logs", requireAuth, saveLog);
  app.delete("/api/v1/ground/logs/:id", requireAuth, deleteLog);
  app.get("/api/v1/ground/targets", requireAuth, readTargets);
  app.put("/api/v1/ground/targets", requireAuth, saveTargets);
}
