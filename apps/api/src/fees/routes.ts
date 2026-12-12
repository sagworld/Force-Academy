import { z } from "zod";
import type { Context, Hono } from "hono";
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
const method = z.enum(["Cash", "UPI", "Card", "Bank", "Cheque", "Other"]);
const paymentStatus = z.enum(["Paid", "Pending", "Overdue"]);
const pageFields = {
  page: z.coerce.number().int().min(1).max(1_000_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
};
const paymentListQuery = z.object({
  ...pageFields,
  studentId: idValue.optional(),
  status: z.enum(["Paid", "Pending", "Overdue", "Void"]).optional(),
  from: isoDate.optional(),
  to: isoDate.optional(),
  method: method.optional(),
  sort: z.string().trim().max(64).optional(),
}).strict();
const overviewQuery = z.object({
  ...pageFields,
  batchId: idValue.optional(),
  search: z.string().trim().max(120).optional(),
  feeStatus: z.enum(["Paid up", "Fee due", "No plan"]).optional(),
  sort: z.string().trim().max(64).optional(),
}).strict();
const createSchema = z.object({
  studentId: idValue,
  amountPaise: z.number().int().positive(),
  status: paymentStatus,
  paidOn: isoDate.optional(),
  dueOn: isoDate.nullable().optional(),
  method,
  reference: z.string().trim().max(120).nullable().optional(),
  description: z.string().trim().min(1).max(500),
}).strict();
const updateSchema = z.object({
  amountPaise: z.number().int().positive().optional(),
  dueOn: isoDate.nullable().optional(),
  description: z.string().trim().min(1).max(500).optional(),
  method: method.optional(),
}).strict().refine((value) => Object.keys(value).length > 0);
const markPaidSchema = z.object({
  paidOn: isoDate.optional(),
  method,
  reference: z.string().trim().max(120).nullable().optional(),
}).strict();
const voidSchema = z.object({ reason: z.string().trim().min(3).max(200) }).strict();
const planSchema = z.object({ totalPaise: z.number().int().min(0) }).strict();
const feeSettingsSchema = z.object({
  messMonthlyPaise: z.number().int().min(0),
  hostelMonthlyPaise: z.number().int().min(0),
  otherFeePaise: z.number().int().min(0),
}).strict();
const itemizedPlanSchema = z.object({
  courseFeePaise: z.number().int().min(0).nullable(),
  booksFeePaise: z.number().int().min(0),
  booksDescription: z.string().trim().max(120),
  kitFeePaise: z.number().int().min(0),
  kitDescription: z.string().trim().max(120),
  otherFeePaise: z.number().int().min(0),
  otherDescription: z.string().trim().max(120),
  messEnabled: z.boolean(),
  messMonthlyPaise: z.number().int().min(0),
  hostelEnabled: z.boolean(),
  hostelMonthlyPaise: z.number().int().min(0),
}).strict();
const billingMonth = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);

interface PaymentRow extends Record<string, unknown> {
  id: string;
  studentId: string;
  studentName: string;
  prn: string;
  receiptNo: string | null;
  amountPaise: number;
  status: "Paid" | "Pending" | "Overdue" | "Void";
  paidOn: string | null;
  dueOn: string | null;
  method: "Cash" | "UPI" | "Card" | "Bank" | "Cheque" | "Other";
  reference: string | null;
  description: string;
  balanceAfterPaise: number | null;
  overpaidPaise: number;
  voidReason: string | null;
  voidedBy: string | null;
  voidedAt: string | null;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

const paymentSelect = `p.id, p.student_id AS studentId, s.name AS studentName, s.prn,
  p.receipt_no AS receiptNo, p.amount_paise AS amountPaise, p.status, p.paid_on AS paidOn,
  p.due_on AS dueOn, p.method, p.reference, p.description,
  p.balance_after_paise AS balanceAfterPaise, p.overpaid_paise AS overpaidPaise,
  p.void_reason AS voidReason, p.voided_by AS voidedBy, p.voided_at AS voidedAt,
  p.created_by AS createdBy, p.created_at AS createdAt, p.updated_at AS updatedAt`;
const paymentFrom = "payments AS p INNER JOIN students AS s ON s.id = p.student_id";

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

function requestIp(context: Context<AppEnvironment>): string | null {
  return context.req.header("cf-connecting-ip") ?? null;
}

function parseSort(value: string | undefined, fields: Record<string, string>, fallback: string): string {
  if (!value) return fallback;
  const match = /^([a-zA-Z]+):(asc|desc)$/i.exec(value);
  if (!match) throw new ApiError("VALIDATION_ERROR", "Sort must use field:asc or field:desc");
  const column = fields[match[1]!];
  if (!column) throw new ApiError("VALIDATION_ERROR", "Sort field is not allowed");
  return `${column} ${match[2]!.toUpperCase()}, p.id ASC`;
}

function scopeStudent(user: AuthenticatedUser, requestedId?: string): string | null {
  if (user.role === "teacher") throw new ApiError("NOT_FOUND", "Resource not found");
  if (user.role === "admin") return requestedId ?? null;
  if (!user.studentId || (requestedId && requestedId !== user.studentId)) {
    throw new ApiError("NOT_FOUND", "Student not found");
  }
  return user.studentId;
}

async function getPayment(database: D1Database, id: string): Promise<PaymentRow | null> {
  return database.prepare(`SELECT ${paymentSelect} FROM ${paymentFrom} WHERE p.id = ? LIMIT 1`)
    .bind(id).first<PaymentRow>();
}

async function paymentForUser(
  database: D1Database,
  id: string,
  user: AuthenticatedUser,
): Promise<PaymentRow> {
  const payment = await getPayment(database, id);
  if (!payment || (user.role === "student" && payment.studentId !== user.studentId)
    || user.role === "teacher") {
    throw new ApiError("NOT_FOUND", "Payment not found");
  }
  return payment;
}

function validateDateRange(from?: string, to?: string): void {
  if (from && to && from > to) {
    throw new ApiError("VALIDATION_ERROR", "The from date must not be after the to date");
  }
}

function validatePaidOn(date: string, context: Context<AppEnvironment>): void {
  if (date > istDateKey(new Date(), context.env.TIMEZONE)) {
    throw new ApiError("VALIDATION_ERROR", "Paid date cannot be in the future");
  }
}

function normalizedCreate(values: z.output<typeof createSchema>) {
  return {
    studentId: values.studentId,
    amountPaise: values.amountPaise,
    status: values.status,
    paidOn: values.paidOn ?? null,
    dueOn: values.dueOn ?? null,
    method: values.method,
    reference: values.reference || null,
    description: values.description,
  };
}

function sameCreateBody(row: PaymentRow, body: ReturnType<typeof normalizedCreate>): boolean {
  return row.studentId === body.studentId
    && row.amountPaise === body.amountPaise
    && row.status === body.status
    && (body.paidOn === null || row.paidOn === body.paidOn)
    && row.dueOn === body.dueOn
    && row.method === body.method
    && row.reference === body.reference
    && row.description === body.description;
}

async function findIdempotentPayment(
  database: D1Database,
  key: string,
  body: ReturnType<typeof normalizedCreate>,
): Promise<PaymentRow | null> {
  const row = await database.prepare(
    `SELECT ${paymentSelect} FROM ${paymentFrom} WHERE p.idempotency_key = ? LIMIT 1`,
  ).bind(key).first<PaymentRow>();
  if (!row) return null;
  if (!sameCreateBody(row, body)) {
    throw new ApiError("CONFLICT", "Idempotency-Key was already used with a different request");
  }
  return row;
}

async function nextReceiptNumber(database: D1Database, paidOn: string): Promise<string> {
  const month = paidOn.slice(0, 4) + paidOn.slice(5, 7);
  const counter = await database.prepare(
    `INSERT INTO counters (key, value) VALUES (?, 1)
     ON CONFLICT(key) DO UPDATE SET value = value + 1
     RETURNING value`,
  ).bind(`receipt:${month}`).first<{ value: number }>();
  if (!counter) throw new Error("Receipt counter did not return a value");
  return `SCA-${month}-${String(counter.value).padStart(4, "0")}`;
}

function balanceExpressions(studentIdExpression: string, amountExpression: string) {
  const paidTotal = `(SELECT COALESCE(SUM(amount_paise), 0) FROM payments
    WHERE student_id = ${studentIdExpression} AND status = 'Paid')`;
  const outstanding = `MAX(0, (SELECT total_paise FROM fee_plans
    WHERE student_id = ${studentIdExpression}) - ${paidTotal})`;
  return {
    balance: `(SELECT CASE WHEN EXISTS (
      SELECT 1 FROM fee_plans WHERE student_id = ${studentIdExpression}
    ) THEN MAX(0, (SELECT total_paise FROM fee_plans
      WHERE student_id = ${studentIdExpression}) - ${paidTotal} - ${amountExpression})
      ELSE NULL END)`,
    overpaid: `(SELECT CASE WHEN EXISTS (
      SELECT 1 FROM fee_plans WHERE student_id = ${studentIdExpression}
    ) THEN MAX(0, ${amountExpression} - ${outstanding}) ELSE 0 END)`,
  };
}

async function listPayments(context: Context<AppEnvironment>): Promise<Response> {
  const user = authenticatedUser(context);
  if (user.role === "teacher") throw new ApiError("NOT_FOUND", "Payments not found");
  const query = paymentListQuery.parse(context.req.query());
  const forcedStudentId = scopeStudent(user, query.studentId);
  validateDateRange(query.from, query.to);
  const predicates = ["1 = 1"];
  const bindings: (string | number)[] = [];
  if (forcedStudentId) {
    predicates.push("p.student_id = ?");
    bindings.push(forcedStudentId);
  }
  if (query.status) {
    predicates.push("p.status = ?");
    bindings.push(query.status);
  }
  if (query.from) {
    predicates.push("p.paid_on >= ?");
    bindings.push(query.from);
  }
  if (query.to) {
    predicates.push("p.paid_on <= ?");
    bindings.push(query.to);
  }
  if (query.method) {
    predicates.push("p.method = ?");
    bindings.push(query.method);
  }
  const where = predicates.join(" AND ");
  const offset = (query.page - 1) * query.pageSize;
  const sort = parseSort(query.sort, {
    studentName: "s.name",
    prn: "s.prn",
    status: "p.status",
    paidOn: "p.paid_on",
    dueOn: "p.due_on",
    amountPaise: "p.amount_paise",
    method: "p.method",
    createdAt: "p.created_at",
  }, "p.created_at DESC, p.id ASC");
  const [count, rows] = await Promise.all([
    context.env.DB.prepare(
      `SELECT COUNT(*) AS total FROM ${paymentFrom} WHERE ${where}`,
    ).bind(...bindings).first<{ total: number }>(),
    context.env.DB.prepare(
      `SELECT ${paymentSelect} FROM ${paymentFrom}
       WHERE ${where} ORDER BY ${sort} LIMIT ? OFFSET ?`,
    ).bind(...bindings, query.pageSize, offset).all<PaymentRow>(),
  ]);
  if (!count || !rows.results) throw new Error("Payment list query returned incomplete results");
  return context.json({
    data: rows.results,
    meta: { total: count.total, page: query.page, pageSize: query.pageSize },
  });
}

async function readPayment(context: Context<AppEnvironment>): Promise<Response> {
  const id = idValue.parse(context.req.param("id"));
  const row = await paymentForUser(context.env.DB, id, authenticatedUser(context));
  return context.json({ data: row });
}

async function createPayment(context: Context<AppEnvironment>): Promise<Response> {
  const user = authenticatedUser(context);
  if (user.role !== "admin") throw new ApiError("NOT_FOUND", "Payment endpoint not found");
  const values = await parseBody(context, createSchema);
  const idempotencyKey = context.req.header("Idempotency-Key")?.trim() || null;
  if (idempotencyKey && idempotencyKey.length > 200) {
    throw new ApiError("VALIDATION_ERROR", "Idempotency-Key must be at most 200 characters");
  }
  const paidOn = values.status === "Paid"
    ? values.paidOn ?? istDateKey(new Date(), context.env.TIMEZONE)
    : null;
  if (values.status !== "Paid" && values.paidOn) {
    throw new ApiError("VALIDATION_ERROR", "Only Paid payments may include paidOn");
  }
  if (paidOn) validatePaidOn(paidOn, context);
  const body = normalizedCreate(values);
  if (idempotencyKey) {
    const existing = await findIdempotentPayment(context.env.DB, idempotencyKey, body);
    if (existing) return context.json({ data: existing });
  }
  const student = await context.env.DB.prepare(
    "SELECT id FROM students WHERE id = ? AND archived_at IS NULL",
  ).bind(values.studentId).first<{ id: string }>();
  if (!student) throw new ApiError("NOT_FOUND", "Student not found");

  const id = prefixedUlid("pay");
  const at = new Date().toISOString();
  const receiptNo = paidOn ? await nextReceiptNumber(context.env.DB, paidOn) : null;
  const expressions = balanceExpressions("?", "?");
  const insert = context.env.DB.prepare(
    `INSERT INTO payments
     (id, student_id, receipt_no, amount_paise, status, paid_on, due_on, method, reference,
      description, balance_after_paise, overpaid_paise, idempotency_key, created_by,
      created_at, updated_at)
     SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?,
       ${values.status === "Paid" ? expressions.balance : "NULL"},
       ${values.status === "Paid" ? expressions.overpaid : "0"},
       ?, ?, ?, ?`,
  ).bind(
    id, values.studentId, receiptNo, values.amountPaise, values.status, paidOn,
    values.dueOn ?? null, values.method, values.reference || null, values.description,
    ...(values.status === "Paid" ? [
      values.studentId, values.studentId, values.studentId, values.amountPaise,
      values.studentId, values.amountPaise, values.studentId, values.studentId,
    ] : []),
    idempotencyKey, user.id, at, at,
  );
  const audit = auditInsertStatement(context.env.DB, {
    actorUserId: user.id,
    action: "payment_created",
    entity: "payment",
    entityId: id,
    details: { studentId: values.studentId, amountPaise: values.amountPaise, status: values.status },
    ip: requestIp(context),
    at,
  });
  try {
    await context.env.DB.batch([insert, audit]);
  } catch (error) {
    if (idempotencyKey) {
      const existing = await findIdempotentPayment(context.env.DB, idempotencyKey, body);
      if (existing) return context.json({ data: existing });
    }
    if (error instanceof Error && /UNIQUE constraint failed/i.test(error.message)) {
      throw new ApiError("CONFLICT", "Payment conflicts with an existing unique value");
    }
    if (error instanceof Error && /FOREIGN KEY constraint failed|CHECK constraint failed/i.test(error.message)) {
      throw new ApiError("VALIDATION_ERROR", "One or more payment values are invalid");
    }
    throw error;
  }
  const created = await getPayment(context.env.DB, id);
  if (!created) throw new Error("Created payment could not be read");
  return context.json({ data: created }, 201);
}

async function updatePayment(context: Context<AppEnvironment>): Promise<Response> {
  const user = authenticatedUser(context);
  if (user.role !== "admin") throw new ApiError("NOT_FOUND", "Payment endpoint not found");
  const values = await parseBody(context, updateSchema);
  const id = idValue.parse(context.req.param("id"));
  const current = await paymentForUser(context.env.DB, id, user);
  if (current.status !== "Pending" && current.status !== "Overdue") {
    throw new ApiError("CONFLICT", "Only Pending or Overdue payments may be edited");
  }
  const fields: Record<string, string> = {
    amountPaise: "amount_paise",
    dueOn: "due_on",
    description: "description",
    method: "method",
  };
  const assignments = Object.keys(values).map((field) => `${fields[field]} = ?`);
  const bindings = Object.entries(values).map(([, value]) => value ?? null) as (string | number | null)[];
  const at = new Date().toISOString();
  assignments.push("updated_at = ?");
  bindings.push(at, id);
  const result = await context.env.DB.prepare(
    `UPDATE payments SET ${assignments.join(", ")} WHERE id = ? AND status IN ('Pending', 'Overdue')`,
  ).bind(...bindings).run();
  if (result.meta.changes !== 1) throw new ApiError("CONFLICT", "Payment can no longer be edited");
  const updated = await getPayment(context.env.DB, id);
  if (!updated) throw new Error("Updated payment could not be read");
  return context.json({ data: updated });
}

async function markPaymentPaid(context: Context<AppEnvironment>): Promise<Response> {
  const user = authenticatedUser(context);
  if (user.role !== "admin") throw new ApiError("NOT_FOUND", "Payment endpoint not found");
  const values = await parseBody(context, markPaidSchema);
  const id = idValue.parse(context.req.param("id"));
  const current = await paymentForUser(context.env.DB, id, user);
  if (current.status !== "Pending" && current.status !== "Overdue") {
    throw new ApiError("CONFLICT", "Only Pending or Overdue payments may be marked Paid");
  }
  const paidOn = values.paidOn ?? istDateKey(new Date(), context.env.TIMEZONE);
  validatePaidOn(paidOn, context);
  const receiptNo = await nextReceiptNumber(context.env.DB, paidOn);
  const at = new Date().toISOString();
  const expressions = balanceExpressions("student_id", "amount_paise");
  const results = await context.env.DB.batch([
    context.env.DB.prepare(
      `UPDATE payments SET status = 'Paid', receipt_no = ?, paid_on = ?, method = ?,
       reference = ?, balance_after_paise = ${expressions.balance},
       overpaid_paise = ${expressions.overpaid}, updated_at = ?
       WHERE id = ? AND status IN ('Pending', 'Overdue')`,
    ).bind(receiptNo, paidOn, values.method, values.reference || null, at, id),
    context.env.DB.prepare(
      `INSERT INTO audit_log
       (id, actor_user_id, action, entity, entity_id, details, ip, at, created_at, updated_at)
       SELECT ?, ?, 'payment_marked_paid', 'payment', ?, json_object('studentId', ?, 'amountPaise', ?),
        ?, ?, ?, ? WHERE changes() = 1 AND EXISTS (
          SELECT 1 FROM payments WHERE id = ? AND status = 'Paid' AND receipt_no = ?
        )`,
    ).bind(
      prefixedUlid("aud"), user.id, id, current.studentId, current.amountPaise,
      requestIp(context), at, at, at, id, receiptNo,
    ),
  ]);
  if (results[0]?.meta.changes !== 1) {
    throw new ApiError("CONFLICT", "Payment can no longer be marked Paid");
  }
  const updated = await getPayment(context.env.DB, id);
  if (!updated) throw new Error("Marked-paid payment could not be read");
  return context.json({ data: updated });
}

async function voidPayment(context: Context<AppEnvironment>): Promise<Response> {
  const user = authenticatedUser(context);
  if (user.role !== "admin") throw new ApiError("NOT_FOUND", "Payment endpoint not found");
  const { reason } = await parseBody(context, voidSchema);
  const id = idValue.parse(context.req.param("id"));
  const current = await paymentForUser(context.env.DB, id, user);
  if (current.status === "Void") throw new ApiError("CONFLICT", "Payment is already void");
  const at = new Date().toISOString();
  const results = await context.env.DB.batch([
    context.env.DB.prepare(
      `UPDATE payments SET status = 'Void', void_reason = ?, voided_by = ?,
       voided_at = ?, updated_at = ? WHERE id = ? AND status IN ('Paid', 'Pending', 'Overdue')`,
    ).bind(reason, user.id, at, at, id),
    context.env.DB.prepare(
      `INSERT INTO audit_log
       (id, actor_user_id, action, entity, entity_id, details, ip, at, created_at, updated_at)
       SELECT ?, ?, 'payment_voided', 'payment', ?, json_object('studentId', ?, 'amountPaise', ?),
        ?, ?, ?, ? WHERE changes() = 1 AND EXISTS (
          SELECT 1 FROM payments WHERE id = ? AND status = 'Void' AND voided_at = ?
            AND voided_by = ? AND void_reason = ?
        )`,
    ).bind(
      prefixedUlid("aud"), user.id, id, current.studentId, current.amountPaise,
      requestIp(context), at, at, at, id, at, user.id, reason,
    ),
  ]);
  if (results[0]?.meta.changes !== 1) {
    throw new ApiError("CONFLICT", "Payment can no longer be voided");
  }
  const updated = await getPayment(context.env.DB, id);
  if (!updated) throw new Error("Voided payment could not be read");
  return context.json({ data: updated });
}

async function paymentReceipt(context: Context<AppEnvironment>): Promise<Response> {
  const user = authenticatedUser(context);
  const id = idValue.parse(context.req.param("id"));
  const payment = await paymentForUser(context.env.DB, id, user);
  if (payment.status !== "Paid") throw new ApiError("NOT_FOUND", "Receipt not found");
  const row = await context.env.DB.prepare(
    `SELECT p.receipt_no AS receiptNo, p.paid_on AS paidOn, p.amount_paise AS amountPaise,
      p.method, p.reference, p.description, p.balance_after_paise AS balanceAfterPaise,
      s.name AS studentName, s.prn, c.name AS courseName, b.name AS batchName,
      a.name AS academyName, a.address AS academyAddress, a.phone AS academyPhone,
      a.email AS academyEmail
     FROM payments AS p INNER JOIN students AS s ON s.id = p.student_id
     LEFT JOIN courses AS c ON c.id = s.course_id
     LEFT JOIN batches AS b ON b.id = s.batch_id
     LEFT JOIN academy_profile AS a ON a.id = 1
     WHERE p.id = ? AND p.status = 'Paid' LIMIT 1`,
  ).bind(id).first<Record<string, unknown>>();
  if (!row) throw new ApiError("NOT_FOUND", "Receipt not found");
  return context.json({
    data: {
      receiptNo: row.receiptNo,
      paidOn: row.paidOn,
      amountPaise: row.amountPaise,
      method: row.method,
      reference: row.reference,
      description: row.description,
      balanceAfterPaise: row.balanceAfterPaise,
      student: {
        name: row.studentName,
        prn: row.prn,
        courseName: row.courseName,
        batchName: row.batchName,
      },
      academy: {
        name: row.academyName,
        address: row.academyAddress,
        phone: row.academyPhone,
        email: row.academyEmail,
      },
    },
  });
}

async function getPlan(context: Context<AppEnvironment>): Promise<Response> {
  const studentId = idValue.parse(context.req.param("studentId"));
  const user = authenticatedUser(context);
  if (scopeStudent(user, studentId) === null) throw new ApiError("NOT_FOUND", "Student not found");
  const row = await context.env.DB.prepare(
    `SELECT s.id AS studentId, s.course_id AS courseId,
       c.default_fee_paise AS courseDefaultFeePaise, fp.total_paise AS totalPaise
     FROM students AS s LEFT JOIN fee_plans AS fp ON fp.student_id = s.id
     LEFT JOIN courses AS c ON c.id = s.course_id
     WHERE s.id = ? AND s.archived_at IS NULL LIMIT 1`,
  ).bind(studentId).first<{
    studentId: string; courseId: string | null; courseDefaultFeePaise: number | null;
    totalPaise: number | null;
  }>();
  if (!row) throw new ApiError("NOT_FOUND", "Student not found");
  const [charges, services, rates, defaults] = await Promise.all([
    context.env.DB.prepare(
      `SELECT id,
        CASE category WHEN 'course' THEN 'Course' WHEN 'mess' THEN 'Mess'
          WHEN 'hostel' THEN 'Hostel' WHEN 'books' THEN 'Books' WHEN 'kit' THEN 'Kit'
          WHEN 'legacy' THEN 'Previous fees' ELSE 'Other' END AS category,
        description, amount_paise AS amountPaise, period_key AS billingMonth,
        created_at AS createdAt
       FROM fee_charges WHERE student_id = ? AND status = 'Active' ORDER BY
        CASE category WHEN 'course' THEN 0 WHEN 'mess' THEN 1 WHEN 'hostel' THEN 2
          WHEN 'books' THEN 3 WHEN 'kit' THEN 4 ELSE 5 END, period_key DESC, created_at DESC`,
    ).bind(studentId).all<Record<string, unknown>>(),
    context.env.DB.prepare(
      `SELECT service, enabled, monthly_amount_paise AS monthlyAmountPaise
       FROM student_fee_services WHERE student_id = ?`,
    ).bind(studentId).all<{ service: "mess" | "hostel"; enabled: number; monthlyAmountPaise: number }>(),
    context.env.DB.prepare(
      "SELECT service, monthly_amount_paise AS monthlyAmountPaise FROM fee_service_rates",
    ).all<{ service: "mess" | "hostel"; monthlyAmountPaise: number }>(),
    context.env.DB.prepare(
      "SELECT other_fee_paise AS otherDefaultFeePaise FROM fee_plan_defaults WHERE id = 1",
    ).first<{ otherDefaultFeePaise: number }>(),
  ]);
  if (!charges.results || !services.results || !rates.results || !defaults) {
    throw new Error("Itemized fee plan query returned incomplete results");
  }
  const serviceMap = new Map(services.results.map((service) => [service.service, service]));
  const rateMap = new Map(rates.results.map((rate) => [rate.service, rate.monthlyAmountPaise]));
  const courseFeePaise = charges.results.find(
    (charge) => charge.category === "Course" && charge.billingMonth === null,
  )?.amountPaise;
  return context.json({
    data: {
      ...row,
      courseFeePaise: courseFeePaise == null ? null : Number(courseFeePaise),
      otherDefaultFeePaise: defaults.otherDefaultFeePaise,
      charges: charges.results,
      services: (["mess", "hostel"] as const).map((service) => ({
        service: service === "mess" ? "Mess" : "Hostel",
        enabled: Boolean(serviceMap.get(service)?.enabled ?? 0),
        monthlyAmountPaise: serviceMap.get(service)?.monthlyAmountPaise ?? rateMap.get(service) ?? 0,
      })),
    },
  });
}

async function setPlan(context: Context<AppEnvironment>): Promise<Response> {
  const user = authenticatedUser(context);
  if (user.role !== "admin") throw new ApiError("NOT_FOUND", "Fee plan endpoint not found");
  const { totalPaise } = await parseBody(context, planSchema);
  const studentId = idValue.parse(context.req.param("studentId"));
  const at = new Date().toISOString();
  const results = await context.env.DB.batch([
    context.env.DB.prepare(
      `UPDATE fee_charges SET status = 'Void', voided_by = ?, voided_at = ?, updated_at = ?
       WHERE student_id = ? AND category IN ('course', 'legacy')
         AND period_key IS NULL AND status = 'Active'`,
    ).bind(user.id, at, at, studentId),
    ...(totalPaise > 0 ? [context.env.DB.prepare(
      `INSERT INTO fee_charges
       (id, student_id, category, description, amount_paise, period_key, created_by, created_at, updated_at)
       SELECT ?, id, 'course', 'Course fee', ?, NULL, ?, ?, ?
       FROM students WHERE id = ? AND archived_at IS NULL`,
    ).bind(prefixedUlid("fee"), totalPaise, user.id, at, at, studentId)] : []),
    context.env.DB.prepare(
      `INSERT INTO fee_plans (student_id, total_paise, updated_by, created_at, updated_at)
       SELECT s.id, ? + COALESCE((
         SELECT SUM(amount_paise) FROM fee_charges
         WHERE student_id = s.id AND status = 'Active'
           AND category NOT IN ('course', 'legacy')
       ), 0), ?, ?, ?
       FROM students AS s WHERE s.id = ? AND s.archived_at IS NULL
       ON CONFLICT(student_id) DO UPDATE SET total_paise = excluded.total_paise,
         updated_by = excluded.updated_by, updated_at = excluded.updated_at`,
    ).bind(totalPaise, user.id, at, at, studentId),
    context.env.DB.prepare(
    `INSERT INTO audit_log
     (id, actor_user_id, action, entity, entity_id, details, ip, at, created_at, updated_at)
     SELECT ?, ?, 'fee_plan_set', 'fee_plan', ?, json_object('totalPaise', ?), ?, ?, ?, ?
     WHERE EXISTS (SELECT 1 FROM fee_plans WHERE student_id = ? AND updated_by = ? AND updated_at = ?)`,
    ).bind(
      prefixedUlid("aud"), user.id, studentId, totalPaise, requestIp(context),
      at, at, at, studentId, user.id, at,
    ),
  ]);
  if (!results.some((result) => result.meta.changes === 1)) throw new ApiError("NOT_FOUND", "Student not found");
  return context.json({ data: { studentId, totalPaise } });
}

async function feeSettings(context: Context<AppEnvironment>): Promise<Response> {
  const user = authenticatedUser(context);
  if (user.role !== "admin") throw new ApiError("NOT_FOUND", "Fee settings not found");
  if (context.req.method === "GET") {
    const [result, defaults] = await Promise.all([
      context.env.DB.prepare(
        "SELECT service, monthly_amount_paise AS monthlyAmountPaise FROM fee_service_rates",
      ).all<{ service: "mess" | "hostel"; monthlyAmountPaise: number }>(),
      context.env.DB.prepare(
        "SELECT other_fee_paise AS otherFeePaise FROM fee_plan_defaults WHERE id = 1",
      ).first<{ otherFeePaise: number }>(),
    ]);
    if (!result.results || !defaults) throw new Error("Fee defaults query returned incomplete results");
    const rates = new Map(result.results.map((row) => [row.service, row.monthlyAmountPaise]));
    return context.json({
      data: {
        messMonthlyPaise: rates.get("mess") ?? 0,
        hostelMonthlyPaise: rates.get("hostel") ?? 0,
        otherFeePaise: defaults.otherFeePaise,
      },
    });
  }
  const values = await parseBody(context, feeSettingsSchema);
  const at = new Date().toISOString();
  await context.env.DB.batch([
    context.env.DB.prepare(
      `INSERT INTO fee_service_rates (service, monthly_amount_paise, updated_by, updated_at)
       VALUES ('mess', ?, ?, ?)
       ON CONFLICT(service) DO UPDATE SET monthly_amount_paise = excluded.monthly_amount_paise,
         updated_by = excluded.updated_by, updated_at = excluded.updated_at`,
    ).bind(values.messMonthlyPaise, user.id, at),
    context.env.DB.prepare(
      `INSERT INTO fee_service_rates (service, monthly_amount_paise, updated_by, updated_at)
       VALUES ('hostel', ?, ?, ?)
       ON CONFLICT(service) DO UPDATE SET monthly_amount_paise = excluded.monthly_amount_paise,
         updated_by = excluded.updated_by, updated_at = excluded.updated_at`,
    ).bind(values.hostelMonthlyPaise, user.id, at),
    context.env.DB.prepare(
      `UPDATE fee_plan_defaults SET other_fee_paise = ?, updated_by = ?, updated_at = ?
       WHERE id = 1`,
    ).bind(values.otherFeePaise, user.id, at),
    auditInsertStatement(context.env.DB, {
      actorUserId: user.id, action: "fee_rates_updated",
      entity: "fee_service_rates", entityId: null, details: values, ip: requestIp(context), at,
    }),
  ]);
  return context.json({ data: values });
}

async function setItemizedPlan(context: Context<AppEnvironment>): Promise<Response> {
  const user = authenticatedUser(context);
  if (user.role !== "admin") throw new ApiError("NOT_FOUND", "Itemized fee plan not found");
  const studentId = idValue.parse(context.req.param("studentId"));
  const values = await parseBody(context, itemizedPlanSchema);
  if ((values.messEnabled && values.messMonthlyPaise <= 0)
    || (values.hostelEnabled && values.hostelMonthlyPaise <= 0)) {
    throw new ApiError("VALIDATION_ERROR", "Enabled Mess and Hostel services need a monthly amount greater than zero");
  }
  const student = await context.env.DB.prepare(
    "SELECT id FROM students WHERE id = ? AND archived_at IS NULL LIMIT 1",
  ).bind(studentId).first<{ id: string }>();
  if (!student) throw new ApiError("NOT_FOUND", "Student not found");
  const at = new Date().toISOString();
  const oneTimeCharges = [
    { category: "course", description: "Course fee", amount: values.courseFeePaise ?? 0 },
    { category: "books", description: values.booksDescription || "Books", amount: values.booksFeePaise },
    { category: "kit", description: values.kitDescription || "Kit", amount: values.kitFeePaise },
    { category: "other", description: values.otherDescription || "Other fee", amount: values.otherFeePaise },
  ].filter((charge) => charge.amount > 0);
  const statements = [
    context.env.DB.prepare(
      `UPDATE fee_charges SET status = 'Void', voided_by = ?, voided_at = ?, updated_at = ?
       WHERE student_id = ? AND category IN ('course', 'books', 'kit', 'other', 'legacy')
         AND period_key IS NULL AND status = 'Active'`,
    ).bind(user.id, at, at, studentId),
    ...oneTimeCharges.map((charge) => context.env.DB.prepare(
      `INSERT INTO fee_charges
       (id, student_id, category, description, amount_paise, period_key, created_by, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, NULL, ?, ?, ?)`,
    ).bind(
      prefixedUlid("fee"), studentId, charge.category, charge.description,
      charge.amount, user.id, at, at,
    )),
    ...([
      { service: "mess", enabled: values.messEnabled, amount: values.messMonthlyPaise },
      { service: "hostel", enabled: values.hostelEnabled, amount: values.hostelMonthlyPaise },
    ] as const).map((service) => context.env.DB.prepare(
      `INSERT INTO student_fee_services
       (student_id, service, enabled, monthly_amount_paise, updated_by, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(student_id, service) DO UPDATE SET enabled = excluded.enabled,
         monthly_amount_paise = excluded.monthly_amount_paise, updated_by = excluded.updated_by,
         updated_at = excluded.updated_at`,
    ).bind(studentId, service.service, service.enabled ? 1 : 0, service.amount, user.id, at)),
    context.env.DB.prepare(
      `INSERT INTO fee_plans (student_id, total_paise, updated_by, created_at, updated_at)
       SELECT ?, COALESCE(SUM(amount_paise), 0), ?, ?, ?
       FROM fee_charges WHERE student_id = ? AND status = 'Active'
       HAVING COUNT(*) > 0
       ON CONFLICT(student_id) DO UPDATE SET total_paise = excluded.total_paise,
         updated_by = excluded.updated_by, updated_at = excluded.updated_at`,
    ).bind(studentId, user.id, at, at, studentId),
    context.env.DB.prepare(
      `DELETE FROM fee_plans WHERE student_id = ?
       AND NOT EXISTS (SELECT 1 FROM fee_charges WHERE student_id = ? AND status = 'Active')`,
    ).bind(studentId, studentId),
    auditInsertStatement(context.env.DB, {
      actorUserId: user.id, action: "itemized_fee_plan_updated",
      entity: "fee_plan", entityId: studentId, details: values, ip: requestIp(context), at,
    }),
  ];
  await context.env.DB.batch(statements);
  const result = await getPlan(context);
  return result;
}

async function monthlyFeePreviewData(database: D1Database, month: string) {
  const result = await database.prepare(
    `SELECT
       COUNT(DISTINCT CASE WHEN charge.id IS NULL THEN service.student_id END) AS studentsToAdd,
       COUNT(CASE WHEN charge.id IS NULL THEN 1 END) AS chargesToAdd,
       COALESCE(SUM(CASE WHEN charge.id IS NULL THEN service.monthly_amount_paise ELSE 0 END), 0) AS amountToAddPaise,
       COUNT(charge.id) AS alreadyGeneratedCount,
       COALESCE(SUM(charge.amount_paise), 0) AS alreadyGeneratedPaise
     FROM student_fee_services AS service
     INNER JOIN students AS s ON s.id = service.student_id AND s.archived_at IS NULL AND s.status = 'Active'
     LEFT JOIN fee_charges AS charge
       ON charge.student_id = service.student_id AND charge.category = service.service
       AND charge.period_key = ? AND charge.status = 'Active'
     WHERE service.enabled = 1 AND service.monthly_amount_paise > 0`,
  ).bind(month).first<Record<string, number>>();
  if (!result) throw new Error("Monthly fee preview returned no result");
  return {
    month,
    studentsToAdd: Number(result.studentsToAdd),
    chargesToAdd: Number(result.chargesToAdd),
    amountToAddPaise: Number(result.amountToAddPaise),
    alreadyGeneratedCount: Number(result.alreadyGeneratedCount),
    alreadyGeneratedPaise: Number(result.alreadyGeneratedPaise),
  };
}

async function monthlyFeePreview(context: Context<AppEnvironment>): Promise<Response> {
  if (authenticatedUser(context).role !== "admin") throw new ApiError("NOT_FOUND", "Monthly fee preview not found");
  const query = z.object({ month: billingMonth }).strict().parse(context.req.query());
  return context.json({ data: await monthlyFeePreviewData(context.env.DB, query.month) });
}

async function generateMonthlyFees(context: Context<AppEnvironment>): Promise<Response> {
  const user = authenticatedUser(context);
  if (user.role !== "admin") throw new ApiError("NOT_FOUND", "Monthly billing not found");
  const body = await parseBody(context, z.object({ month: billingMonth }).strict());
  const at = new Date().toISOString();
  const statements = (["mess", "hostel"] as const).map((service) => context.env.DB.prepare(
    `INSERT OR IGNORE INTO fee_charges
     (id, student_id, category, description, amount_paise, period_key, created_by, created_at, updated_at)
     SELECT lower(hex(randomblob(16))), service.student_id, service.service, service.service || ' fee',
       service.monthly_amount_paise, ?, ?, ?, ?
     FROM student_fee_services AS service
     INNER JOIN students AS s ON s.id = service.student_id
     WHERE service.enabled = 1 AND service.service = ?
       AND service.monthly_amount_paise > 0 AND s.archived_at IS NULL AND s.status = 'Active'
       AND NOT EXISTS (
         SELECT 1 FROM fee_charges AS existing
         WHERE existing.student_id = service.student_id AND existing.category = service.service
           AND existing.period_key = ? AND existing.status = 'Active'
       )`,
  ).bind(body.month, user.id, at, at, service, body.month));
  statements.push(context.env.DB.prepare(
    `INSERT INTO fee_plans (student_id, total_paise, updated_by, created_at, updated_at)
     SELECT student_id, SUM(amount_paise), ?, ?, ? FROM fee_charges
     WHERE status = 'Active'
       AND student_id IN (SELECT student_id FROM fee_charges WHERE period_key = ? AND status = 'Active')
     GROUP BY student_id
     ON CONFLICT(student_id) DO UPDATE SET total_paise = excluded.total_paise,
       updated_by = excluded.updated_by, updated_at = excluded.updated_at`,
  ).bind(user.id, at, at, body.month));
  statements.push(auditInsertStatement(context.env.DB, {
    actorUserId: user.id, action: "monthly_fees_generated",
    entity: "fee_charges", entityId: body.month, details: { month: body.month },
    ip: requestIp(context), at,
  }));
  await context.env.DB.batch(statements);
  return context.json({ data: await monthlyFeePreviewData(context.env.DB, body.month) });
}

async function feeSummary(context: Context<AppEnvironment>): Promise<Response> {
  const query = z.object({ studentId: idValue.optional() }).strict().parse(context.req.query());
  const user = authenticatedUser(context);
  const studentId = scopeStudent(user, query.studentId);
  if (!studentId) throw new ApiError("VALIDATION_ERROR", "studentId is required");
  const row = await context.env.DB.prepare(
    `SELECT s.id AS studentId, fp.total_paise AS totalPaise,
      COALESCE(SUM(CASE WHEN p.status = 'Paid' THEN p.amount_paise ELSE 0 END), 0) AS paidPaise,
      MAX(CASE WHEN p.status = 'Paid' THEN p.paid_on ELSE NULL END) AS lastPaymentOn
     FROM students AS s
     LEFT JOIN fee_plans AS fp ON fp.student_id = s.id
     LEFT JOIN payments AS p ON p.student_id = s.id
     WHERE s.id = ? AND s.archived_at IS NULL
     GROUP BY s.id, fp.total_paise LIMIT 1`,
  ).bind(studentId).first<{
    studentId: string;
    totalPaise: number | null;
    paidPaise: number;
    lastPaymentOn: string | null;
  }>();
  if (!row) throw new ApiError("NOT_FOUND", "Student not found");
  const paidPaise = Number(row.paidPaise);
  const totalPaise = row.totalPaise === null ? null : Number(row.totalPaise);
  const balancePaise = totalPaise === null ? null : Math.max(0, totalPaise - paidPaise);
  return context.json({
    data: {
      totalPaise,
      paidPaise,
      balancePaise,
      overpaidPaise: totalPaise === null ? 0 : Math.max(0, paidPaise - totalPaise),
      feeStatus: totalPaise === null ? "No plan" : balancePaise === 0 ? "Paid up" : "Fee due",
      lastPaymentOn: row.lastPaymentOn,
    },
  });
}

function feeStatusSql(): string {
  return `CASE WHEN fp.student_id IS NULL THEN 'No plan'
    WHEN COALESCE(paid.paid_paise, 0) >= fp.total_paise THEN 'Paid up'
    ELSE 'Fee due' END`;
}

async function feeOverview(context: Context<AppEnvironment>): Promise<Response> {
  const query = overviewQuery.parse(context.req.query());
  const predicates = ["s.archived_at IS NULL"];
  const bindings: (string | number)[] = [];
  if (query.batchId) {
    predicates.push("s.batch_id = ?");
    bindings.push(query.batchId);
  }
  if (query.search) {
    predicates.push("(s.name LIKE ? OR s.prn LIKE ?)");
    bindings.push(`%${query.search}%`, `%${query.search}%`);
  }
  if (query.feeStatus) {
    predicates.push(`${feeStatusSql()} = ?`);
    bindings.push(query.feeStatus);
  }
  const where = predicates.join(" AND ");
  const offset = (query.page - 1) * query.pageSize;
  const sortFields: Record<string, string> = {
    name: "s.name",
    prn: "s.prn",
    totalPaise: "fp.total_paise",
    paidPaise: "COALESCE(paid.paid_paise, 0)",
    balancePaise: "CASE WHEN fp.student_id IS NULL THEN NULL ELSE MAX(0, fp.total_paise - COALESCE(paid.paid_paise, 0)) END",
    feeStatus: feeStatusSql(),
    batchName: "b.name",
  };
  let sort = "s.name COLLATE NOCASE ASC, s.id ASC";
  if (query.sort) {
    const match = /^([a-zA-Z]+):(asc|desc)$/i.exec(query.sort);
    if (!match) throw new ApiError("VALIDATION_ERROR", "Sort must use field:asc or field:desc");
    const column = sortFields[match[1]!];
    if (!column) throw new ApiError("VALIDATION_ERROR", "Sort field is not allowed");
    sort = `${column} ${match[2]!.toUpperCase()}, s.id ASC`;
  }
  const from = `students AS s
    LEFT JOIN fee_plans AS fp ON fp.student_id = s.id
    LEFT JOIN (SELECT student_id, SUM(amount_paise) AS paid_paise FROM payments
      WHERE status = 'Paid' GROUP BY student_id) AS paid ON paid.student_id = s.id
    LEFT JOIN batches AS b ON b.id = s.batch_id`;
  const [count, rows] = await Promise.all([
    context.env.DB.prepare(
      `SELECT COUNT(*) AS total FROM ${from} WHERE ${where}`,
    ).bind(...bindings).first<{ total: number }>(),
    context.env.DB.prepare(
      `SELECT s.id AS studentId, s.name AS studentName, s.prn, s.batch_id AS batchId,
        b.name AS batchName, fp.total_paise AS totalPaise,
        COALESCE(paid.paid_paise, 0) AS paidPaise,
        CASE WHEN fp.student_id IS NULL THEN NULL
          ELSE MAX(0, fp.total_paise - COALESCE(paid.paid_paise, 0)) END AS balancePaise,
        ${feeStatusSql()} AS feeStatus
       FROM ${from} WHERE ${where} ORDER BY ${sort} LIMIT ? OFFSET ?`,
    ).bind(...bindings, query.pageSize, offset).all<Record<string, unknown>>(),
  ]);
  if (!count || !rows.results) throw new Error("Fee overview query returned incomplete results");
  return context.json({
    data: rows.results,
    meta: { total: count.total, page: query.page, pageSize: query.pageSize },
  });
}

export function registerFeeRoutes(app: Hono<AppEnvironment>): void {
  const signedIn = requireAuth;
  app.get("/api/v1/fees/payments", signedIn, listPayments);
  app.post("/api/v1/fees/payments", signedIn, createPayment);
  app.get("/api/v1/fees/payments/:id/receipt", signedIn, paymentReceipt);
  app.post("/api/v1/fees/payments/:id/mark-paid", signedIn, markPaymentPaid);
  app.post("/api/v1/fees/payments/:id/void", signedIn, voidPayment);
  app.get("/api/v1/fees/payments/:id", signedIn, readPayment);
  app.put("/api/v1/fees/payments/:id", signedIn, updatePayment);
  app.get("/api/v1/fees/plans/:studentId", signedIn, getPlan);
  app.put("/api/v1/fees/plans/:studentId", signedIn, setPlan);
  app.put("/api/v1/fees/plans/:studentId/itemized", signedIn, setItemizedPlan);
  app.get("/api/v1/fees/settings", signedIn, feeSettings);
  app.put("/api/v1/fees/settings", signedIn, feeSettings);
  app.get("/api/v1/fees/monthly/preview", signedIn, monthlyFeePreview);
  app.post("/api/v1/fees/monthly/generate", signedIn, generateMonthlyFees);
  app.get("/api/v1/fees/summary", signedIn, feeSummary);
  app.get("/api/v1/fees/overview", signedIn, (context, next) => {
    if (authenticatedUser(context).role !== "admin") {
      throw new ApiError("NOT_FOUND", "Fee overview not found");
    }
    return next();
  }, feeOverview);
}
