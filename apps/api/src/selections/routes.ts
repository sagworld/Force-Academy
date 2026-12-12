import { z } from "zod";
import type { Context, Hono } from "hono";
import { prefixedUlid } from "../../../../shared/ids.js";
import type { AppEnvironment } from "../bindings.js";
import { auditInsertStatement } from "../audit.js";
import { authenticatedUser, requireRole } from "../auth.js";
import { ApiError } from "../errors.js";

const selectionId = z.string().trim().min(1).max(64);
const selectionBody = z.object({
  studentId: selectionId,
  post: z.string().trim().min(1).max(120),
}).strict();

async function parseBody(context: Context<AppEnvironment>) {
  let value: unknown;
  try {
    value = await context.req.json();
  } catch (error) {
    if (error instanceof SyntaxError || error instanceof TypeError) {
      throw new ApiError("VALIDATION_ERROR", "Request body must be valid JSON");
    }
    throw error;
  }
  return selectionBody.parse(value);
}

function throwWriteError(error: unknown): never {
  if (error instanceof Error) {
    if (/UNIQUE constraint failed/i.test(error.message)) {
      throw new ApiError("CONFLICT", "This student already has a selection for that post");
    }
    if (/FOREIGN KEY constraint failed/i.test(error.message)) {
      throw new ApiError("VALIDATION_ERROR", "The selected student is invalid");
    }
  }
  throw error;
}

export function registerSelectionRoutes(app: Hono<AppEnvironment>): void {
  app.get("/api/v1/selections", requireRole("admin"), async (context) => {
    const result = await context.env.DB.prepare(
      `SELECT selection.id, selection.student_id AS studentId, student.name AS studentName,
        student.photo_file_id AS photoFileId, selection.post, selection.created_at AS createdAt
       FROM student_selections AS selection
       INNER JOIN students AS student ON student.id = selection.student_id
       ORDER BY selection.created_at DESC, selection.id`,
    ).all<{
      id: string;
      studentId: string;
      studentName: string;
      photoFileId: string | null;
      post: string;
      createdAt: string;
    }>();
    if (!result.results) throw new Error("Selection list query returned incomplete results");
    return context.json({ data: result.results });
  });

  app.post("/api/v1/selections", requireRole("admin"), async (context) => {
    const values = await parseBody(context);
    const student = await context.env.DB.prepare(
      `SELECT id FROM students
       WHERE id = ? AND status = 'Active' AND archived_at IS NULL`,
    ).bind(values.studentId).first<{ id: string }>();
    if (!student) throw new ApiError("NOT_FOUND", "Active student not found");

    const user = authenticatedUser(context);
    const id = prefixedUlid("sel");
    const at = new Date().toISOString();
    try {
      await context.env.DB.batch([
        context.env.DB.prepare(
          `INSERT INTO student_selections (id, student_id, post, created_by, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?)`,
        ).bind(id, values.studentId, values.post, user.id, at, at),
        auditInsertStatement(context.env.DB, {
          actorUserId: user.id,
          action: "created",
          entity: "student_selection",
          entityId: id,
          details: { student_id: values.studentId, post: values.post },
          ip: context.req.header("cf-connecting-ip") ?? null,
          at,
        }),
      ]);
    } catch (error) {
      throwWriteError(error);
    }

    const record = await context.env.DB.prepare(
      `SELECT selection.id, selection.student_id AS studentId, student.name AS studentName,
        student.photo_file_id AS photoFileId, selection.post, selection.created_at AS createdAt
       FROM student_selections AS selection
       INNER JOIN students AS student ON student.id = selection.student_id
       WHERE selection.id = ?`,
    ).bind(id).first();
    if (!record) throw new Error("Created selection could not be loaded");
    return context.json({ data: record }, 201);
  });

  app.delete("/api/v1/selections/:id", requireRole("admin"), async (context) => {
    const id = selectionId.parse(context.req.param("id"));
    const existing = await context.env.DB.prepare(
      "SELECT student_id AS studentId, post FROM student_selections WHERE id = ?",
    ).bind(id).first<{ studentId: string; post: string }>();
    if (!existing) throw new ApiError("NOT_FOUND", "Selection not found");

    const user = authenticatedUser(context);
    const at = new Date().toISOString();
    const results = await context.env.DB.batch([
      context.env.DB.prepare("DELETE FROM student_selections WHERE id = ?").bind(id),
      auditInsertStatement(context.env.DB, {
        actorUserId: user.id,
        action: "deleted",
        entity: "student_selection",
        entityId: id,
        details: { student_id: existing.studentId, post: existing.post },
        ip: context.req.header("cf-connecting-ip") ?? null,
        at,
      }),
    ]);
    if (results[0]?.meta.changes !== 1) throw new ApiError("NOT_FOUND", "Selection not found");
    return context.body(null, 204);
  });
}
