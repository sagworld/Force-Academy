import { z } from "zod";
import type { Context, Hono } from "hono";
import { prefixedUlid } from "../../../../shared/ids.js";
import type { AppEnvironment } from "../bindings.js";
import { auditInsertStatement } from "../audit.js";
import { authenticatedUser, requireRole } from "../auth.js";
import { ApiError } from "../errors.js";
import {
  decryptConnectorToken,
  encryptConnectorToken,
  normalizeConnectorUrl,
} from "../connectors/security.js";
import { parseAcademyEnrollmentCode } from "../connectors/enrollment-code.js";

const idValue = z.string().trim().min(1).max(64);
const connectAcademySchema = z.object({
  code: z.string().trim().min(1).max(2048),
}).strict();
const academyCreateSchema = z.object({
  name: z.string().trim().min(1).max(120),
  baseUrl: z.string().trim().min(1).max(500),
  token: z.string().min(32).max(512),
}).strict();
const examSchema = z.object({
  academyId: idValue,
  title: z.string().trim().min(1).max(200),
  subject: z.string().trim().min(1).max(120),
  description: z.string().trim().max(4000).nullable(),
  scheduledAt: z.string().datetime({ offset: true }).transform((value) =>
    new Date(value).toISOString()),
  closesAt: z.string().datetime({ offset: true }).nullable().transform((value) =>
    value === null ? null : new Date(value).toISOString()),
  durationMinutes: z.number().int().min(1).max(600),
  batchIds: z.array(idValue).min(1).max(100),
  questions: z.array(z.object({
    text: z.string().trim().min(1).max(1000),
    options: z.array(z.string().trim().min(1).max(300)).min(2).max(6),
    correctIndex: z.number().int().min(0).max(5),
  }).strict().superRefine((question, context) => {
    if (question.correctIndex >= question.options.length) {
      context.addIssue({ code: z.ZodIssueCode.custom, path: ["correctIndex"], message: "Invalid answer key" });
    }
  })).min(1).max(100),
}).strict().superRefine((exam, context) => {
  if (new Set(exam.batchIds).size !== exam.batchIds.length) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ["batchIds"], message: "Batch IDs must be unique" });
  }
  if (exam.closesAt && exam.closesAt <= exam.scheduledAt) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ["closesAt"], message: "Closing time must be after schedule" });
  }
});

interface AcademyConnectorRow {
  id: string;
  name: string;
  base_url: string;
  token_ciphertext: string;
}

interface PrimeExamRow {
  id: string;
  academy_id: string;
  academy_name: string;
  external_id: string;
  title: string;
  payload: string;
  status: "SendFailed" | "PendingApproval" | "Approved" | "Rejected";
  remote_exam_id: string | null;
  last_error: string | null;
  created_at: string;
  updated_at: string;
}

async function academyForRequest(
  context: Context<AppEnvironment>,
  id: string,
): Promise<AcademyConnectorRow> {
  const academy = await context.env.DB.prepare(
    `SELECT id, name, base_url, token_ciphertext FROM prime_academies
     WHERE id = ? AND active = 1 LIMIT 1`,
  ).bind(id).first<AcademyConnectorRow>();
  if (!academy) throw new ApiError("NOT_FOUND", "Academy connector not found");
  return academy;
}

async function parseBody<T extends z.ZodType>(
  context: Context<AppEnvironment>,
  schema: T,
): Promise<z.output<T>> {
  let value: unknown;
  try {
    value = await context.req.json();
  } catch (error) {
    if (error instanceof SyntaxError || error instanceof TypeError) {
      throw new ApiError("VALIDATION_ERROR", "Request body must be valid JSON");
    }
    throw error;
  }
  return schema.parse(value);
}

async function connectorRequest(
  context: Context<AppEnvironment>,
  academy: AcademyConnectorRow,
  path: string,
  init: RequestInit = {},
): Promise<unknown> {
  const token = await decryptConnectorToken(
    academy.token_ciphertext,
    context.env.CONNECTOR_ENCRYPTION_KEY,
  );
  let response: Response;
  try {
    response = await fetch(`${academy.base_url}${path}`, {
      ...init,
      redirect: "manual",
      signal: AbortSignal.timeout(10_000),
      headers: {
        Accept: "application/json",
        Authorization: `Bearer ${token}`,
        ...(init.body ? { "Content-Type": "application/json" } : {}),
        ...init.headers,
      },
    });
  } catch {
    throw new ApiError("INTERNAL", "Academy connector could not be reached");
  }
  if (response.type === "opaqueredirect" || (response.status >= 300 && response.status < 400)) {
    throw new ApiError("INTERNAL", "Academy connector returned a redirect response");
  }
  if (!response.ok) {
    throw new ApiError("INTERNAL", "Academy connector rejected the request");
  }
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw new ApiError("INTERNAL", "Academy connector returned an invalid response");
  }
  if (!body || typeof body !== "object" || !("data" in body)) {
    throw new ApiError("INTERNAL", "Academy connector returned an invalid response");
  }
  return body.data;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function mapExam(row: PrimeExamRow) {
  return {
    id: row.id,
    academyId: row.academy_id,
    academyName: row.academy_name,
    externalId: row.external_id,
    title: row.title,
    status: row.status,
    lastError: row.last_error,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

async function createAcademy(context: Context<AppEnvironment>): Promise<Response> {
  const body = await parseBody(context, academyCreateSchema);
  const baseUrl = normalizeConnectorUrl(body.baseUrl);
  const tokenCiphertext = await encryptConnectorToken(
    body.token,
    context.env.CONNECTOR_ENCRYPTION_KEY,
  );
  const actor = authenticatedUser(context);
  const id = prefixedUlid("acd");
  const at = new Date().toISOString();
  await context.env.DB.batch([
    context.env.DB.prepare(
      `INSERT INTO prime_academies
       (id, name, base_url, token_ciphertext, active, created_by, created_at, updated_at)
       VALUES (?, ?, ?, ?, 1, ?, ?, ?)`,
    ).bind(id, body.name, baseUrl, tokenCiphertext, actor.id, at, at),
    auditInsertStatement(context.env.DB, {
      actorUserId: actor.id,
      action: "academy_connector_created",
      entity: "prime_academy",
      entityId: id,
      details: { name: body.name, host: new URL(baseUrl).hostname },
      ip: context.req.header("cf-connecting-ip") ?? null,
      at,
    }),
  ]);
  return context.json({ data: { id, name: body.name, active: true } }, 201);
}

async function connectAcademy(context: Context<AppEnvironment>): Promise<Response> {
  const body = await parseBody(context, connectAcademySchema);
  let baseUrl: string;
  let enrollmentBody: { invitationToken: string } | { academyCode: string };
  if (context.env.APP_ENV === "local" && /^[A-Fa-f0-9]{12,64}$/.test(body.code)) {
    baseUrl = normalizeConnectorUrl("http://127.0.0.1:5173", true);
    enrollmentBody = { academyCode: body.code.toUpperCase() };
  } else {
    const code = parseAcademyEnrollmentCode(body.code);
    baseUrl = normalizeConnectorUrl(code.baseUrl, context.env.APP_ENV === "local");
    enrollmentBody = { invitationToken: code.invitationToken };
  }
  const existing = await context.env.DB.prepare(
    "SELECT id FROM prime_academies WHERE base_url = ? AND active = 1 LIMIT 1",
  ).bind(baseUrl).first<{ id: string }>();
  if (existing) throw new ApiError("CONFLICT", "This academy is already connected");

  let response: Response;
  try {
    response = await fetch(`${baseUrl}/api/v1/connector/enroll`, {
      method: "POST",
      redirect: "manual",
      signal: AbortSignal.timeout(10_000),
      headers: { Accept: "application/json", "Content-Type": "application/json" },
      body: JSON.stringify(enrollmentBody),
    });
  } catch (error) {
    console.error("Academy connector enrollment request failed", error);
    throw new ApiError("INTERNAL", "Academy connector could not be reached");
  }
  if (response.type === "opaqueredirect" || (response.status >= 300 && response.status < 400)) {
    throw new ApiError("INTERNAL", "Academy connector returned a redirect response");
  }
  if (!response.ok) throw new ApiError("UNAUTHENTICATED", "Academy code is invalid or expired");

  let responseBody: unknown;
  try {
    responseBody = await response.json();
  } catch {
    throw new ApiError("INTERNAL", "Academy connector returned an invalid response");
  }
  const enrollment = z.object({
    data: z.object({
      name: z.string().trim().min(1).max(120),
      token: z.string().regex(/^[-A-Za-z0-9._~+/=]{32,512}$/),
    }).strict(),
  }).strict().safeParse(responseBody);
  if (!enrollment.success) {
    throw new ApiError("INTERNAL", "Academy connector returned invalid enrollment details");
  }

  const actor = authenticatedUser(context);
  const id = prefixedUlid("acd");
  const at = new Date().toISOString();
  const tokenCiphertext = await encryptConnectorToken(
    enrollment.data.data.token,
    context.env.CONNECTOR_ENCRYPTION_KEY,
  );
  await context.env.DB.batch([
    context.env.DB.prepare(
      `INSERT INTO prime_academies
       (id, name, base_url, token_ciphertext, active, created_by, created_at, updated_at)
       VALUES (?, ?, ?, ?, 1, ?, ?, ?)`,
    ).bind(id, enrollment.data.data.name, baseUrl, tokenCiphertext, actor.id, at, at),
    auditInsertStatement(context.env.DB, {
      actorUserId: actor.id,
      action: "academy_connector_created",
      entity: "prime_academy",
      entityId: id,
      details: { name: enrollment.data.data.name, host: new URL(baseUrl).hostname },
      ip: context.req.header("cf-connecting-ip") ?? null,
      at,
    }),
  ]);
  return context.json({
    data: { id, name: enrollment.data.data.name, active: true },
  }, 201);
}

async function listAcademies(context: Context<AppEnvironment>): Promise<Response> {
  const result = await context.env.DB.prepare(
    `SELECT id, name FROM prime_academies WHERE active = 1
     ORDER BY name COLLATE NOCASE, id`,
  ).all<{ id: string; name: string }>();
  if (!result.results) throw new Error("Prime academy query returned no result");
  return context.json({ data: result.results });
}

async function listBatches(context: Context<AppEnvironment>): Promise<Response> {
  const id = idValue.parse(context.req.param("id"));
  const academy = await academyForRequest(context, id);
  const data = await connectorRequest(context, academy, "/api/v1/connector/batches");
  if (
    !Array.isArray(data) ||
    !data.every((batch) => isRecord(batch) && typeof batch.id === "string" && typeof batch.name === "string")
  ) {
    throw new ApiError("INTERNAL", "Academy connector returned invalid batches");
  }
  return context.json({ data });
}

async function loadPrimeExam(
  context: Context<AppEnvironment>,
  id: string,
): Promise<PrimeExamRow> {
  const row = await context.env.DB.prepare(
    `SELECT pe.id, pe.academy_id, pa.name AS academy_name,
       pe.external_id, pe.title, pe.payload, pe.status, pe.remote_exam_id,
       pe.last_error, pe.created_at, pe.updated_at
     FROM prime_exams AS pe
     INNER JOIN prime_academies AS pa ON pa.id = pe.academy_id
     WHERE pe.id = ? LIMIT 1`,
  ).bind(id).first<PrimeExamRow>();
  if (!row) throw new ApiError("NOT_FOUND", "Paper not found");
  return row;
}

async function sendExam(context: Context<AppEnvironment>, row: PrimeExamRow): Promise<Response> {
  const academy = await academyForRequest(context, row.academy_id);
  const payload = JSON.parse(row.payload) as z.output<typeof examSchema>;
  try {
    const data = await connectorRequest(context, academy, "/api/v1/connector/exams", {
      method: "POST",
      body: JSON.stringify({ ...payload, externalId: row.external_id }),
    });
    if (
      !isRecord(data) ||
      data.externalId !== row.external_id ||
      typeof data.examId !== "string" ||
      data.status !== "Pending"
    ) {
      throw new ApiError("INTERNAL", "Academy connector returned an invalid exam status");
    }
    const at = new Date().toISOString();
    await context.env.DB.prepare(
      `UPDATE prime_exams
       SET status = 'PendingApproval', remote_exam_id = ?, last_error = NULL, updated_at = ?
       WHERE id = ?`,
    ).bind(data.examId, at, row.id).run();
    return context.json({ data: { ...mapExam(row), status: "PendingApproval", lastError: null } });
  } catch (error) {
    await context.env.DB.prepare(
      `UPDATE prime_exams SET status = 'SendFailed',
       last_error = 'Academy connector could not accept this paper.', updated_at = ?
       WHERE id = ?`,
    ).bind(new Date().toISOString(), row.id).run();
    throw error;
  }
}

async function createExam(context: Context<AppEnvironment>): Promise<Response> {
  const input = await parseBody(context, examSchema);
  const actor = authenticatedUser(context);
  const academy = await academyForRequest(context, input.academyId);
  const id = prefixedUlid("pex");
  const externalId = prefixedUlid("exr");
  const now = new Date().toISOString();
  const { academyId: _academyId, ...payload } = input;
  await context.env.DB.prepare(
    `INSERT INTO prime_exams
     (id, academy_id, external_id, title, payload, status, remote_exam_id,
      last_error, created_by, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, 'SendFailed', NULL, NULL, ?, ?, ?)`,
  ).bind(id, academy.id, externalId, input.title, JSON.stringify(payload), actor.id, now, now).run();
  const row = await loadPrimeExam(context, id);
  return sendExam(context, row);
}

async function listExams(context: Context<AppEnvironment>): Promise<Response> {
  const result = await context.env.DB.prepare(
    `SELECT pe.id, pe.academy_id, pa.name AS academy_name,
       pe.external_id, pe.title, pe.payload, pe.status, pe.remote_exam_id,
       pe.last_error, pe.created_at, pe.updated_at
     FROM prime_exams AS pe
     INNER JOIN prime_academies AS pa ON pa.id = pe.academy_id
     ORDER BY pe.created_at DESC, pe.id DESC
     LIMIT 100`,
  ).all<PrimeExamRow>();
  if (!result.results) throw new Error("Prime paper query returned no result");
  return context.json({ data: result.results.map(mapExam) });
}

async function retryExam(context: Context<AppEnvironment>): Promise<Response> {
  const row = await loadPrimeExam(context, idValue.parse(context.req.param("id")));
  if (row.status !== "SendFailed") throw new ApiError("CONFLICT", "Only failed papers can be resent");
  return sendExam(context, row);
}

async function syncExam(context: Context<AppEnvironment>): Promise<Response> {
  const row = await loadPrimeExam(context, idValue.parse(context.req.param("id")));
  if (!row.remote_exam_id) throw new ApiError("CONFLICT", "Paper has not reached the academy yet");
  const academy = await academyForRequest(context, row.academy_id);
  const data = await connectorRequest(
    context,
    academy,
    `/api/v1/connector/exams/${encodeURIComponent(row.external_id)}`,
  );
  if (!isRecord(data) || !["Pending", "Approved", "Rejected"].includes(String(data.status))) {
    throw new ApiError("INTERNAL", "Academy connector returned an invalid approval status");
  }
  const status = data.status === "Pending" ? "PendingApproval" : data.status;
  await context.env.DB.prepare(
    "UPDATE prime_exams SET status = ?, updated_at = ? WHERE id = ?",
  ).bind(status, new Date().toISOString(), row.id).run();
  return context.json({ data: { ...mapExam(row), status } });
}

export function registerPrimeRoutes(app: Hono<AppEnvironment>): void {
  app.get("/api/v1/prime/academies", requireRole("prime"), listAcademies);
  app.post("/api/v1/prime/academies", requireRole("prime"), createAcademy);
  app.post("/api/v1/prime/academies/connect", requireRole("prime"), connectAcademy);
  app.get("/api/v1/prime/academies/:id/batches", requireRole("prime"), listBatches);
  app.get("/api/v1/prime/exams", requireRole("prime"), listExams);
  app.post("/api/v1/prime/exams", requireRole("prime"), createExam);
  app.post("/api/v1/prime/exams/:id/send", requireRole("prime"), retryExam);
  app.post("/api/v1/prime/exams/:id/sync", requireRole("prime"), syncExam);
}
