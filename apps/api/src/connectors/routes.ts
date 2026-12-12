import { z } from "zod";
import type { Context, Hono } from "hono";
import { prefixedUlid } from "../../../../shared/ids.js";
import type { AppEnvironment } from "../bindings.js";
import { auditInsertStatement } from "../audit.js";
import { authenticatedUser, requireRole } from "../auth.js";
import { ApiError } from "../errors.js";
import { createAcademyEnrollmentCode, hashAcademyInvitationToken } from "./enrollment-code.js";
import { normalizeConnectorUrl, verifyBearerToken } from "./security.js";

const claimInvitationSchema = z.object({
  invitationToken: z.string().regex(/^[A-Fa-f0-9]{64}$/),
}).strict();
const localAcademyCodeSchema = z.object({
  academyCode: z.string().regex(/^[A-Fa-f0-9]{12,64}$/),
}).strict();
const localClaimSchema = z.union([claimInvitationSchema, localAcademyCodeSchema]);

const connectorUserId = "usr-prime-connector";
const connectorPasswordHash =
  "pbkdf2$100000$AAAAAAAAAAAAAAAAAAAAAA==$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=";

const importedExamSchema = z.object({
  externalId: z.string().trim().min(1).max(64),
  title: z.string().trim().min(1).max(200),
  subject: z.string().trim().min(1).max(120),
  description: z.string().trim().max(4000).nullable(),
  scheduledAt: z.string().datetime({ offset: true }).transform((value) =>
    new Date(value).toISOString()),
  closesAt: z.string().datetime({ offset: true }).nullable().transform((value) =>
    value === null ? null : new Date(value).toISOString()),
  durationMinutes: z.number().int().min(1).max(600),
  batchIds: z.array(z.string().trim().min(1).max(64)).min(1).max(100),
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

async function authenticateConnector(
  context: Context<AppEnvironment>,
  next: () => Promise<void>,
): Promise<void> {
  if (!(await verifyBearerToken(context.req.raw, context.env.ACADEMY_CONNECTOR_TOKEN))) {
    throw new ApiError("UNAUTHENTICATED", "Invalid academy connector credentials");
  }
  await next();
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

async function listBatches(context: Context<AppEnvironment>): Promise<Response> {
  const result = await context.env.DB.prepare(
    `SELECT id, name FROM batches
     WHERE archived_at IS NULL
     ORDER BY name COLLATE NOCASE, id`,
  ).all<{ id: string; name: string }>();
  if (!result.results) throw new Error("Academy connector batch query returned no result");
  return context.json({ data: result.results });
}

async function receiveExam(context: Context<AppEnvironment>): Promise<Response> {
  const parsed = await parseBody(context, importedExamSchema);
  const input = {
    ...parsed,
    batchIds: [...parsed.batchIds].sort(),
  };
  const payloadHash = Array.from(
    new Uint8Array(await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(JSON.stringify(input)),
    )),
    (byte) => byte.toString(16).padStart(2, "0"),
  ).join("");

  const existing = await context.env.DB.prepare(
    `SELECT exam_id AS examId, payload_hash AS payloadHash, status
     FROM exam_approval_requests WHERE external_id = ? LIMIT 1`,
  ).bind(input.externalId).first<{ examId: string; payloadHash: string; status: string }>();
  if (existing) {
    if (existing.payloadHash !== payloadHash) {
      throw new ApiError("CONFLICT", "This external exam ID was already used with a different paper");
    }
    return context.json({
      data: { externalId: input.externalId, examId: existing.examId, status: existing.status },
    });
  }

  const batchRows = await context.env.DB.prepare(
    `SELECT id FROM batches
     WHERE archived_at IS NULL AND id IN (SELECT value FROM json_each(?))`,
  ).bind(JSON.stringify(input.batchIds)).all<{ id: string }>();
  if (!batchRows.results || batchRows.results.length !== input.batchIds.length) {
    throw new ApiError("NOT_FOUND", "One or more academy batches are unavailable");
  }

  const examId = prefixedUlid("exm");
  const now = new Date().toISOString();
  await context.env.DB.batch([
    context.env.DB.prepare(
      `INSERT OR IGNORE INTO users
       (id, role, login_id, name, password_hash, must_change_password, status,
        student_id, trainer_id, failed_attempts, locked_until, created_at, updated_at, portal_type)
       VALUES (?, 'admin', 'prime-connector@invalid.local', 'Prime exam connector',
        ?, 0, 'disabled', NULL, NULL, 0, NULL, ?, ?, 'academy')`,
    ).bind(connectorUserId, connectorPasswordHash, now, now),
    context.env.DB.prepare(
      `INSERT INTO exams
       (id, title, subject, description, scheduled_at, closes_at, duration_minutes,
        status, attachment_file_id, created_by, archived_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'Draft', NULL, ?, NULL, ?, ?)`,
    ).bind(
      examId,
      input.title,
      input.subject,
      input.description,
      input.scheduledAt,
      input.closesAt,
      input.durationMinutes,
      connectorUserId,
      now,
      now,
    ),
    context.env.DB.prepare(
      `INSERT INTO exam_batches (exam_id, batch_id)
       SELECT ?, value FROM json_each(?)`,
    ).bind(examId, JSON.stringify(input.batchIds)),
    context.env.DB.prepare(
      `INSERT INTO exam_questions
       (id, exam_id, position, text, options, correct_index, created_at)
       SELECT json_extract(item.value, '$.id'), ?, json_extract(item.value, '$.position'),
         json_extract(item.value, '$.text'), json_extract(item.value, '$.options'),
         json_extract(item.value, '$.correctIndex'), ?
       FROM json_each(?) AS item`,
    ).bind(
      examId,
      now,
      JSON.stringify(input.questions.map((question, index) => ({
        id: prefixedUlid("que"),
        position: index + 1,
        ...question,
      }))),
    ),
    context.env.DB.prepare(
      `INSERT INTO exam_approval_requests
       (exam_id, external_id, payload_hash, status, created_at, updated_at)
       VALUES (?, ?, ?, 'Pending', ?, ?)`,
    ).bind(examId, input.externalId, payloadHash, now, now),
    auditInsertStatement(context.env.DB, {
      actorUserId: null,
      action: "exam_received_for_approval",
      entity: "exam",
      entityId: examId,
      details: { externalId: input.externalId, batchCount: input.batchIds.length },
      ip: context.req.header("cf-connecting-ip") ?? null,
      at: now,
    }),
  ]);
  return context.json({
    data: { externalId: input.externalId, examId, status: "Pending" },
  }, 201);
}

async function readExamStatus(context: Context<AppEnvironment>): Promise<Response> {
  const externalId = z.string().trim().min(1).max(64).parse(context.req.param("externalId"));
  const request = await context.env.DB.prepare(
    `SELECT ar.status, e.id AS examId, e.scheduled_at AS scheduledAt
     FROM exam_approval_requests AS ar
     INNER JOIN exams AS e ON e.id = ar.exam_id
     WHERE ar.external_id = ? AND e.archived_at IS NULL
     LIMIT 1`,
  ).bind(externalId).first<{
    status: "Pending" | "Approved" | "Rejected";
    examId: string;
    scheduledAt: string;
  }>();
  if (!request) throw new ApiError("NOT_FOUND", "Transferred examination not found");
  return context.json({ data: request });
}

async function createInvitation(context: Context<AppEnvironment>): Promise<Response> {
  const baseUrl = normalizeConnectorUrl(context.env.APP_ORIGIN, context.env.APP_ENV === "local");
  const connectorToken = context.env.ACADEMY_CONNECTOR_TOKEN;
  if (!connectorToken || !/^[-A-Za-z0-9._~+/=]{32,512}$/.test(connectorToken)) {
    throw new ApiError("INTERNAL", "Academy connector token is not configured");
  }
  const profile = await context.env.DB.prepare(
    "SELECT name, academy_code AS academyCode FROM academy_profile WHERE id = 1 LIMIT 1",
  ).first<{ name: string; academyCode: string }>();
  if (!profile?.name.trim()) throw new ApiError("NOT_FOUND", "Academy profile is unavailable");

  const now = new Date();
  const createdAt = now.toISOString();
  const expiresAt = new Date(now.getTime() + 30 * 60 * 1000).toISOString();
  const invitationToken = Array.from(
    crypto.getRandomValues(new Uint8Array(32)),
    (byte) => byte.toString(16).padStart(2, "0"),
  ).join("");
  const tokenHash = await hashAcademyInvitationToken(invitationToken);
  await context.env.DB.prepare(
    `DELETE FROM academy_connector_invitations
     WHERE expires_at <= ? OR (used_at IS NOT NULL AND used_at <= ?)`,
  ).bind(createdAt, new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString()).run();
  await context.env.DB.prepare(
    `INSERT INTO academy_connector_invitations
     (id, token_hash, created_by, created_at, expires_at, used_at)
     VALUES (?, ?, ?, ?, ?, NULL)`,
  ).bind(
    prefixedUlid("aci"),
    tokenHash,
    authenticatedUser(context).id,
    createdAt,
    expiresAt,
  ).run();

  return context.json({
    data: {
      code: createAcademyEnrollmentCode(baseUrl, invitationToken),
      academyName: profile.name,
      academyCode: profile.academyCode,
      expiresAt,
    },
  }, 201);
}

async function claimInvitation(context: Context<AppEnvironment>): Promise<Response> {
  if (context.req.header("Origin")) {
    throw new ApiError("FORBIDDEN", "Academy enrollment codes are server-to-server only");
  }
  const body = await parseBody(
    context,
    context.env.APP_ENV === "local" ? localClaimSchema : claimInvitationSchema,
  );
  const connectorToken = context.env.ACADEMY_CONNECTOR_TOKEN;
  if (!connectorToken || !/^[-A-Za-z0-9._~+/=]{32,512}$/.test(connectorToken)) {
    throw new ApiError("INTERNAL", "Academy connector token is not configured");
  }
  const profile = await context.env.DB.prepare(
    "SELECT name, academy_code AS academyCode FROM academy_profile WHERE id = 1 LIMIT 1",
  ).first<{ name: string; academyCode: string }>();
  if (!profile?.name.trim()) throw new ApiError("NOT_FOUND", "Academy profile is unavailable");

  if ("academyCode" in body) {
    const storedCode = profile.academyCode.toUpperCase();
    const providedCode = body.academyCode.toUpperCase();
    const matchesStoredCode = providedCode === storedCode
      || (storedCode.length === 12 && providedCode.length === 16
        && providedCode.startsWith(storedCode));
    if (!matchesStoredCode) {
      throw new ApiError("UNAUTHENTICATED", "Academy Code is invalid");
    }
    return context.json({ data: { name: profile.name, token: connectorToken } });
  }

  const now = new Date().toISOString();
  const result = await context.env.DB.prepare(
    `UPDATE academy_connector_invitations
     SET used_at = ?
     WHERE token_hash = ? AND used_at IS NULL AND expires_at > ?`,
  ).bind(now, await hashAcademyInvitationToken(body.invitationToken), now).run();
  if (result.meta.changes !== 1) {
    throw new ApiError("UNAUTHENTICATED", "Academy code is invalid, expired, or already used");
  }
  return context.json({ data: { name: profile.name, token: connectorToken } });
}

export function registerAcademyConnectorRoutes(app: Hono<AppEnvironment>): void {
  app.post("/api/v1/connector/invitations", requireRole("admin"), createInvitation);
  app.post("/api/v1/connector/enroll", claimInvitation);
  app.get("/api/v1/connector/batches", authenticateConnector, listBatches);
  app.post("/api/v1/connector/exams", authenticateConnector, receiveExam);
  app.get("/api/v1/connector/exams/:externalId", authenticateConnector, readExamStatus);
}
