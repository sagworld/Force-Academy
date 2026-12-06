import { z } from "zod";
import type { Context, Hono } from "hono";
import { prefixedUlid } from "../../../../shared/ids.js";
import type { AppEnvironment, AuthenticatedUser } from "../bindings.js";
import { auditInsertStatement } from "../audit.js";
import { authenticatedUser, requireAuth } from "../auth.js";
import { ApiError } from "../errors.js";
import {
  activateFileStatement, assertAttachableFile, markFileDeletingStatement, removeDeletingFile,
  type StoredFile,
} from "../files/service.js";

const idValue = z.string().trim().min(1).max(64);
const pageFields = {
  page: z.coerce.number().int().min(1).max(1_000_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
};
const querySchema = z.object({
  ...pageFields,
  search: z.string().trim().max(120).optional(),
  subject: z.string().trim().max(100).optional(),
  status: z.enum(["Published", "Draft"]).optional(),
  sort: z.string().trim().max(64).optional(),
}).strict();
const noteCreateSchema = z.object({
  title: z.string().trim().min(1).max(160),
  subject: z.string().trim().min(1).max(100),
  description: z.string().trim().min(1).max(4000),
  status: z.enum(["Published", "Draft"]).default("Draft"),
  fileId: idValue.nullable().optional(),
}).strict();
const noteUpdateSchema = noteCreateSchema.partial().refine((value) => Object.keys(value).length > 0);
const publicationSchema = z.object({ published: z.boolean() }).strict();
const columns = `n.id, n.title, n.subject, n.description, n.status, n.file_id AS fileId,
  n.created_by AS createdBy, n.created_at AS createdAt, n.updated_at AS updatedAt,
  f.id AS attachedFileId, f.original_name AS attachedFileName, f.mime AS attachedFileMime,
  f.size_bytes AS attachedFileSize`;

interface NoteRow extends Record<string, unknown> {
  id: string;
  title: string;
  subject: string;
  description: string;
  status: "Published" | "Draft";
  fileId: string | null;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  attachedFileId: string | null;
  attachedFileName: string | null;
  attachedFileMime: string | null;
  attachedFileSize: number | null;
}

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

function noteDto(row: NoteRow, user: AuthenticatedUser) {
  return {
    id: row.id,
    title: row.title,
    subject: row.subject,
    description: row.description,
    status: row.status,
    file: row.attachedFileId ? {
      id: row.attachedFileId,
      name: row.attachedFileName,
      mime: row.attachedFileMime,
      sizeBytes: row.attachedFileSize,
    } : null,
    canManage: canManage(user, row),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function listScope(user: AuthenticatedUser): { sql: string; bindings: string[] } {
  if (user.role === "admin") return { sql: "1 = 1", bindings: [] };
  if (user.role === "teacher") {
    return { sql: "(n.created_by = ? OR n.status = 'Published')", bindings: [user.id] };
  }
  return { sql: "n.status = 'Published' AND n.file_id IS NOT NULL AND f.status = 'active'", bindings: [] };
}

function sortExpression(value?: string): string {
  if (!value) return "n.created_at DESC, n.id ASC";
  const match = /^([a-zA-Z]+):(asc|desc)$/i.exec(value);
  if (!match) throw new ApiError("VALIDATION_ERROR", "Sort must use field:asc or field:desc");
  const fields: Record<string, string> = {
    title: "n.title",
    subject: "n.subject",
    status: "n.status",
    createdAt: "n.created_at",
    updatedAt: "n.updated_at",
  };
  const column = fields[match[1]!];
  if (!column) throw new ApiError("VALIDATION_ERROR", "Sort field is not allowed");
  return `${column} ${match[2]!.toUpperCase()}, n.id ASC`;
}

function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, "\\$&");
}

async function getNote(
  database: D1Database,
  id: string,
  user: AuthenticatedUser,
): Promise<NoteRow | null> {
  const scope = listScope(user);
  return database.prepare(
    `SELECT ${columns} FROM notes AS n
     LEFT JOIN files AS f ON f.id = n.file_id AND f.status = 'active'
     WHERE n.id = ? AND ${scope.sql} LIMIT 1`,
  ).bind(id, ...scope.bindings).first<NoteRow>();
}

function canManage(user: AuthenticatedUser, row: NoteRow): boolean {
  return user.role === "admin" || (user.role === "teacher" && row.createdBy === user.id);
}

function assertCanManage(user: AuthenticatedUser, row: NoteRow): void {
  if (!canManage(user, row)) throw new ApiError("NOT_FOUND", "Note not found");
}

async function assertCanCreate(user: AuthenticatedUser): Promise<void> {
  if (user.role !== "admin" && user.role !== "teacher") {
    throw new ApiError("NOT_FOUND", "Notes endpoint not found");
  }
}

async function fileForNote(
  context: Context<AppEnvironment>,
  fileId: string | null | undefined,
  user: AuthenticatedUser,
): Promise<StoredFile | null> {
  return assertAttachableFile(context.env.DB, fileId ?? null, "note_attachment", user);
}

async function listNotes(context: Context<AppEnvironment>): Promise<Response> {
  const user = authenticatedUser(context);
  const query = querySchema.parse(context.req.query());
  const scope = listScope(user);
  const predicates = [scope.sql];
  const bindings: (string | number)[] = [...scope.bindings];
  if (query.subject) {
    predicates.push("n.subject = ?");
    bindings.push(query.subject);
  }
  if (query.status) {
    predicates.push("n.status = ?");
    bindings.push(query.status);
  }
  if (query.search) {
    const search = `%${escapeLike(query.search)}%`;
    predicates.push("(n.title LIKE ? ESCAPE '\\' OR n.subject LIKE ? ESCAPE '\\' OR n.description LIKE ? ESCAPE '\\')");
    bindings.push(search, search, search);
  }
  const where = predicates.join(" AND ");
  const offset = (query.page - 1) * query.pageSize;
  const [count, rows] = await Promise.all([
    context.env.DB.prepare(
      `SELECT COUNT(*) AS total FROM notes AS n
       LEFT JOIN files AS f ON f.id = n.file_id AND f.status = 'active'
       WHERE ${where}`,
    ).bind(...bindings).first<{ total: number }>(),
    context.env.DB.prepare(
      `SELECT ${columns} FROM notes AS n
       LEFT JOIN files AS f ON f.id = n.file_id AND f.status = 'active'
       WHERE ${where} ORDER BY ${sortExpression(query.sort)} LIMIT ? OFFSET ?`,
    ).bind(...bindings, query.pageSize, offset).all<NoteRow>(),
  ]);
  if (!count || !rows.results) throw new Error("Note list query returned incomplete results");
  return context.json({
    data: rows.results.map((row) => noteDto(row, user)),
    meta: { total: count.total, page: query.page, pageSize: query.pageSize },
  });
}

async function readNote(context: Context<AppEnvironment>): Promise<Response> {
  const note = await getNote(
    context.env.DB,
    idValue.parse(context.req.param("id")),
    authenticatedUser(context),
  );
  if (!note) throw new ApiError("NOT_FOUND", "Note not found");
  return context.json({ data: noteDto(note, authenticatedUser(context)) });
}

async function createNote(context: Context<AppEnvironment>): Promise<Response> {
  const user = authenticatedUser(context);
  await assertCanCreate(user);
  const values = await parseBody(context, noteCreateSchema);
  const file = await fileForNote(context, values.fileId, user);
  const id = prefixedUlid("nte");
  const at = new Date().toISOString();
  const statements = [
    context.env.DB.prepare(
      `INSERT INTO notes
       (id, title, subject, description, status, file_id, created_by, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).bind(id, values.title, values.subject, values.description, values.status, file?.id ?? null, user.id, at, at),
  ];
  if (file) statements.push(context.env.DB.prepare(
    `UPDATE files SET status = 'active', updated_at = ?
     WHERE id = ? AND status IN ('pending', 'active')`,
  ).bind(at, file.id));
  statements.push(auditInsertStatement(context.env.DB, {
    actorUserId: user.id,
    action: "note_created",
    entity: "note",
    entityId: id,
    details: { ...(file ? { fileId: file.id } : {}) },
    ip: requestIp(context),
    at,
  }));
  await context.env.DB.batch(statements);
  const created = await getNote(context.env.DB, id, user);
  if (!created) throw new Error("Created note could not be loaded");
  return context.json({ data: noteDto(created, user) }, 201);
}

async function updateNote(context: Context<AppEnvironment>): Promise<Response> {
  const user = authenticatedUser(context);
  const id = idValue.parse(context.req.param("id"));
  const current = await getNote(context.env.DB, id, user);
  if (!current) throw new ApiError("NOT_FOUND", "Note not found");
  assertCanManage(user, current);
  const changes = await parseBody(context, noteUpdateSchema);
  const fileChanged = Object.prototype.hasOwnProperty.call(changes, "fileId");
  const nextFileId = fileChanged ? changes.fileId ?? null : current.fileId;
  const file = fileChanged && nextFileId !== current.fileId
    ? await fileForNote(context, nextFileId, user)
    : null;
  const at = new Date().toISOString();
  const fields: Record<string, unknown> = {
    title: changes.title,
    subject: changes.subject,
    description: changes.description,
    status: changes.status,
  };
  const entries = Object.entries(fields).filter(([, value]) => value !== undefined);
  if (fileChanged) entries.push(["file_id", nextFileId]);
  const assignments = entries.map(([key]) => `${key === "fileId" ? "file_id" : key} = ?`);
  assignments.push("updated_at = ?");
  const statements = [
    context.env.DB.prepare(`UPDATE notes SET ${assignments.join(", ")} WHERE id = ?`)
      .bind(...entries.map(([, value]) => value), at, id),
  ];
  if (file && (file.status === "pending" || file.status === "active")) {
    statements.push(context.env.DB.prepare(
      `UPDATE files SET status = 'active', updated_at = ? WHERE id = ? AND status IN ('pending', 'active')`,
    ).bind(at, file.id));
  }
  if (fileChanged && current.fileId && current.fileId !== nextFileId) {
    statements.push(context.env.DB.prepare(
      "UPDATE files SET status = 'deleting', updated_at = ? WHERE id = ? AND status != 'deleting'",
    ).bind(at, current.fileId));
  }
  statements.push(auditInsertStatement(context.env.DB, {
    actorUserId: user.id,
    action: "updated",
    entity: "note",
    entityId: id,
    details: { changed_fields: Object.keys(changes) },
    ip: requestIp(context),
    at,
  }));
  await context.env.DB.batch(statements);
  const updated = await getNote(context.env.DB, id, user);
  if (!updated) throw new Error("Updated note could not be loaded");
  return context.json({ data: noteDto(updated, user) });
}

async function deleteNote(context: Context<AppEnvironment>): Promise<Response> {
  const user = authenticatedUser(context);
  const id = idValue.parse(context.req.param("id"));
  const note = await getNote(context.env.DB, id, user);
  if (!note) throw new ApiError("NOT_FOUND", "Note not found");
  assertCanManage(user, note);
  const file = note.fileId
    ? await context.env.DB.prepare(
      "SELECT id, r2_key AS r2Key FROM files WHERE id = ? LIMIT 1",
    ).bind(note.fileId).first<{ id: string; r2Key: string }>()
    : null;
  const at = new Date().toISOString();
  const statements = [
    context.env.DB.prepare("DELETE FROM notes WHERE id = ?").bind(id),
  ];
  if (file) statements.push(markFileDeletingStatement(context.env.DB, file.id, at));
  statements.push(auditInsertStatement(context.env.DB, {
    actorUserId: user.id,
    action: "deleted",
    entity: "note",
    entityId: id,
    details: { ...(file ? { fileId: file.id } : {}) },
    ip: requestIp(context),
    at,
  }));
  await context.env.DB.batch(statements);

  if (file) {
    await removeDeletingFile(context.env.DB, context.env.FILES, file);
  }
  return context.body(null, 204);
}

async function setPublication(context: Context<AppEnvironment>): Promise<Response> {
  const user = authenticatedUser(context);
  const id = idValue.parse(context.req.param("id"));
  const note = await getNote(context.env.DB, id, user);
  if (!note) throw new ApiError("NOT_FOUND", "Note not found");
  assertCanManage(user, note);
  const { published } = await parseBody(context, publicationSchema);
  const status = published ? "Published" : "Draft";
  const at = new Date().toISOString();
  await context.env.DB.batch([
    context.env.DB.prepare("UPDATE notes SET status = ?, updated_at = ? WHERE id = ?")
      .bind(status, at, id),
    auditInsertStatement(context.env.DB, {
      actorUserId: user.id,
      action: published ? "published" : "unpublished",
      entity: "note",
      entityId: id,
      ip: requestIp(context),
      at,
    }),
  ]);
  const updated = await getNote(context.env.DB, id, user);
  if (!updated) throw new Error("Published note could not be loaded");
  return context.json({ data: noteDto(updated, user) });
}

export function registerNoteRoutes(app: Hono<AppEnvironment>): void {
  app.get("/api/v1/notes", requireAuth, listNotes);
  app.post("/api/v1/notes", requireAuth, createNote);
  app.get("/api/v1/notes/:id", requireAuth, readNote);
  app.put("/api/v1/notes/:id", requireAuth, updateNote);
  app.delete("/api/v1/notes/:id", requireAuth, deleteNote);
  app.patch("/api/v1/notes/:id/publication", requireAuth, setPublication);
}
