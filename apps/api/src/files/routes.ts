import { z } from "zod";
import type { Context, Hono } from "hono";
import { prefixedUlid } from "../../../../shared/ids.js";
import type { AppEnvironment, AuthenticatedUser } from "../bindings.js";
import { auditInsertStatement } from "../audit.js";
import { authenticatedUser, requireAuth } from "../auth.js";
import { ApiError } from "../errors.js";
import { enforceRateLimit, USER_RATE_WINDOW_MS } from "../rate-limit.js";
import {
  fileDto, getStoredFile, type FilePurpose, type StoredFile,
} from "./service.js";

const purposes = [
  "note_attachment", "exam_attachment", "logo", "fee_qr", "student_photo",
] as const satisfies readonly FilePurpose[];
const purposeSchema = z.enum(purposes);
const MAX_MULTIPART_OVERHEAD = 64 * 1024;
const MAX_FILE_BYTES = 25 * 1024 * 1024;
const DOCUMENT_TYPES: Record<string, { mime: string[]; magic: (bytes: Uint8Array) => boolean }> = {
  ".pdf": { mime: ["application/pdf"], magic: (bytes) => startsWith(bytes, [0x25, 0x50, 0x44, 0x46]) },
  ".txt": { mime: ["text/plain"], magic: () => true },
  ".md": { mime: ["text/markdown", "text/plain"], magic: () => true },
  ".doc": { mime: ["application/msword"], magic: (bytes) => startsWith(bytes, [0xd0, 0xcf, 0x11, 0xe0]) },
  ".docx": {
    mime: ["application/vnd.openxmlformats-officedocument.wordprocessingml.document"],
    magic: (bytes) => startsWith(bytes, [0x50, 0x4b, 0x03, 0x04]),
  },
};
const IMAGE_TYPES: Record<string, { mime: string; magic: (bytes: Uint8Array) => boolean }> = {
  ".png": { mime: "image/png", magic: (bytes) => startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]) },
  ".jpg": { mime: "image/jpeg", magic: (bytes) => startsWith(bytes, [0xff, 0xd8, 0xff]) },
  ".jpeg": { mime: "image/jpeg", magic: (bytes) => startsWith(bytes, [0xff, 0xd8, 0xff]) },
  ".webp": {
    mime: "image/webp",
    magic: (bytes) => startsWith(bytes, [0x52, 0x49, 0x46, 0x46])
      && String.fromCharCode(...bytes.slice(8, 12)) === "WEBP",
  },
  ".gif": {
    mime: "image/gif",
    magic: (bytes) => startsWith(bytes, [0x47, 0x49, 0x46, 0x38])
      && (bytes[4] === 0x37 || bytes[4] === 0x39) && bytes[5] === 0x61,
  },
};
const purposeConfig: Record<FilePurpose, { maxBytes: number; roles: AuthenticatedUser["role"][]; images: boolean }> = {
  note_attachment: { maxBytes: 25 * 1024 * 1024, roles: ["admin", "teacher"], images: false },
  exam_attachment: { maxBytes: 5 * 1024 * 1024, roles: ["admin", "teacher"], images: false },
  logo: { maxBytes: 1024 * 1024, roles: ["admin"], images: true },
  fee_qr: { maxBytes: 1024 * 1024, roles: ["admin"], images: true },
  student_photo: { maxBytes: 1024 * 1024, roles: ["admin"], images: true },
};

interface FileLookup {
  r2_key: string;
  original_name: string;
  mime: string;
  size_bytes: number;
  purpose: FilePurpose;
}

function startsWith(bytes: Uint8Array, magic: number[]): boolean {
  return magic.every((byte, index) => bytes[index] === byte);
}

function validation(message: string): never {
  throw new ApiError("VALIDATION_ERROR", message);
}

function safeOriginalName(name: string): string {
  const withoutPath = name.split(/[\\/]/).pop() || "";
  const safe = withoutPath.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 255);
  if (!safe || safe === "." || safe === "..") validation("A valid file name is required");
  return safe;
}

function validateFileBytes(
  name: string,
  mime: string,
  purpose: FilePurpose,
  bytes: Uint8Array,
): void {
  const extension = name.slice(name.lastIndexOf(".")).toLowerCase();
  const config = purposeConfig[purpose];
  if (config.images) {
    const type = IMAGE_TYPES[extension];
    if (!type || mime !== type.mime || !type.magic(bytes)
      || (purpose !== "logo" && extension === ".gif")) {
      validation("The file extension, MIME type, and contents must match an allowed image format");
    }
    return;
  }

  const type = DOCUMENT_TYPES[extension];
  if (!type || !type.mime.includes(mime) || !type.magic(bytes)) {
    validation("The file extension, MIME type, and contents must match an allowed document format");
  }
  if (extension === ".txt" || extension === ".md") {
    if (bytes.includes(0)) validation("Text files must not contain NUL bytes");
    try {
      new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    } catch {
      validation("Text files must contain valid UTF-8");
    }
  }
}

function fileResponse(
  object: R2ObjectBody,
  file: Pick<FileLookup, "original_name" | "mime" | "purpose">,
  cacheControl: string,
): Response {
  const isImage = ["logo", "fee_qr", "student_photo"].includes(file.purpose);
  const headers = new Headers({
    "Content-Type": file.mime,
    "X-Content-Type-Options": "nosniff",
    "Cache-Control": cacheControl,
    "Content-Disposition": isImage
      ? "inline"
      : `attachment; filename*=UTF-8''${encodeURIComponent(file.original_name)}`,
  });
  if (object.size > 0) headers.set("Content-Length", String(object.size));
  if (!object.body) throw new Error("R2 file content stream is unavailable");
  return new Response(object.body, { headers });
}

async function fileAccessAllowed(
  database: D1Database,
  file: StoredFile,
  user: AuthenticatedUser,
): Promise<boolean> {
  if (file.status === "pending") return file.uploadedBy === user.id;
  if (file.status !== "active") return false;
  if (file.purpose === "logo") return true;
  if (file.purpose === "fee_qr") return user.role === "admin" || user.role === "student";
  if (file.purpose === "note_attachment") {
    const predicates = user.role === "admin"
      ? "1 = 1"
      : user.role === "teacher"
        ? "(n.created_by = ? OR n.status = 'Published')"
        : "n.status = 'Published'";
    const statement = database.prepare(
      `SELECT n.id FROM notes AS n WHERE n.file_id = ? AND ${predicates} LIMIT 1`,
    );
    const row = user.role === "teacher"
      ? await statement.bind(file.id, user.id).first<{ id: string }>()
      : await statement.bind(file.id).first<{ id: string }>();
    return Boolean(row);
  }
  if (file.purpose === "exam_attachment") {
    if (user.role === "admin") {
      const row = await database.prepare(
        "SELECT id FROM exams WHERE attachment_file_id = ? LIMIT 1",
      ).bind(file.id).first<{ id: string }>();
      return Boolean(row);
    }
    if (user.role === "teacher") {
      const row = await database.prepare(
        `SELECT e.id FROM exams AS e
         WHERE e.attachment_file_id = ? AND e.created_by = ?
           AND NOT EXISTS (
             SELECT 1 FROM exam_batches AS eb
             INNER JOIN batches AS b ON b.id = eb.batch_id
             WHERE eb.exam_id = e.id AND b.trainer_id != ?
           )
         LIMIT 1`,
      ).bind(file.id, user.id, user.trainerId ?? "").first<{ id: string }>();
      return Boolean(row);
    }
    if (!user.studentId) return false;
    const row = await database.prepare(
      `SELECT a.id FROM exams AS e
       INNER JOIN exam_attempts AS a ON a.exam_id = e.id
       INNER JOIN exam_batches AS eb ON eb.exam_id = e.id
       INNER JOIN students AS s ON s.id = a.student_id AND s.batch_id = eb.batch_id
       WHERE e.attachment_file_id = ? AND a.student_id = ?
         AND a.status IN ('InProgress', 'Submitted', 'AutoSubmitted')
       LIMIT 1`,
    ).bind(file.id, user.studentId).first<{ id: string }>();
    return Boolean(row);
  }
  if (file.purpose === "student_photo") {
    if (user.role === "admin") {
      const row = await database.prepare(
        `SELECT id FROM students WHERE photo_file_id = ?
         UNION ALL
         SELECT id FROM admissions WHERE photo_file_id = ?
         LIMIT 1`,
      ).bind(file.id, file.id).first<{ id: string }>();
      return Boolean(row);
    }
    const scope = user.role === "teacher"
      ? `s.batch_id IN (SELECT id FROM batches WHERE trainer_id = ? AND archived_at IS NULL)`
      : "s.id = ?";
    const statement = database.prepare(
      `SELECT s.id FROM students AS s WHERE s.photo_file_id = ? AND ${scope} LIMIT 1`,
    );
    const actorId = user.role === "teacher" ? user.trainerId : user.studentId;
    const row = await statement.bind(file.id, actorId).first<{ id: string }>();
    return Boolean(row);
  }
  return false;
}

async function streamStoredFile(
  context: Context<AppEnvironment>,
  file: FileLookup,
  cacheControl: string,
): Promise<Response> {
  const object = await context.env.FILES.get(file.r2_key);
  if (!object) throw new Error("Active file row has no matching R2 object");
  return fileResponse(object, file, cacheControl);
}

async function uploadFile(context: Context<AppEnvironment>): Promise<Response> {
  const user = authenticatedUser(context);
  const contentLengthHeader = context.req.header("Content-Length");
  const declaredLength = contentLengthHeader === undefined ? null : Number(contentLengthHeader);
  if (declaredLength !== null && (!Number.isSafeInteger(declaredLength) || declaredLength < 0)) {
    validation("Content-Length is invalid");
  }
  const contentType = context.req.header("Content-Type") || "";
  if (!contentType.toLowerCase().startsWith("multipart/form-data;")) {
    validation("Upload must use multipart/form-data");
  }
  if (declaredLength !== null && declaredLength > MAX_FILE_BYTES + MAX_MULTIPART_OVERHEAD) {
    validation("The file exceeds the maximum upload size");
  }

  let form: FormData;
  try {
    form = await context.req.formData();
  } catch (error) {
    if (error instanceof TypeError || error instanceof SyntaxError) {
      validation("Upload form data is invalid");
    }
    throw error;
  }
  const files = form.getAll("file");
  if (files.length !== 1 || !(files[0] instanceof File)) {
    validation("Upload must include exactly one file");
  }
  const purposeValue = form.get("purpose");
  if (typeof purposeValue !== "string") validation("Upload purpose is required");
  const purpose = purposeSchema.parse(purposeValue);
  const constraints = purposeConfig[purpose];
  if (!constraints.roles.includes(user.role)) {
    throw new ApiError("NOT_FOUND", "Upload endpoint not found");
  }
  if (declaredLength !== null && declaredLength > constraints.maxBytes + MAX_MULTIPART_OVERHEAD) {
    validation("The file exceeds the size limit for this purpose");
  }
  const file = files[0];
  if (file.size === 0) validation("Empty files cannot be uploaded");
  if (file.size > constraints.maxBytes) validation("The file exceeds the size limit for this purpose");
  const originalName = safeOriginalName(file.name);
  const bytes = new Uint8Array(await file.arrayBuffer());
  validateFileBytes(originalName, file.type, purpose, bytes);
  const sha256Bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  const sha256 = Array.from(sha256Bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  const id = prefixedUlid("fil");
  const r2Key = `files/${new Date().getUTCFullYear()}/${id}`;
  const at = new Date().toISOString();
  await context.env.DB.prepare(
    `INSERT INTO files
     (id, r2_key, original_name, mime, size_bytes, sha256, purpose, uploaded_by, status, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?)`,
  ).bind(id, r2Key, originalName, file.type, file.size, sha256, purpose, user.id, at, at).run();
  try {
    await context.env.FILES.put(r2Key, bytes, { httpMetadata: { contentType: file.type } });
  } catch (error) {
    await context.env.DB.prepare("DELETE FROM files WHERE id = ? AND status = 'pending'").bind(id).run();
    throw error;
  }
  await auditInsertStatement(context.env.DB, {
    actorUserId: user.id,
    action: "file_uploaded",
    entity: "file",
    entityId: id,
    details: { purpose, sizeBytes: file.size },
    ip: context.req.header("cf-connecting-ip") ?? null,
    at,
  }).run();
  const stored = await getStoredFile(context.env.DB, id);
  if (!stored) throw new Error("Uploaded file row could not be loaded");
  return context.json({ data: fileDto(stored) }, 201);
}

async function privateFileContent(context: Context<AppEnvironment>): Promise<Response> {
  const user = authenticatedUser(context);
  const id = z.string().trim().min(1).max(64).parse(context.req.param("id"));
  const file = await getStoredFile(context.env.DB, id);
  if (!file || !(await fileAccessAllowed(context.env.DB, file, user))) {
    throw new ApiError("NOT_FOUND", "File not found");
  }
  return streamStoredFile(context, {
    r2_key: file.r2Key,
    original_name: file.originalName,
    mime: file.mime,
    size_bytes: file.sizeBytes,
    purpose: file.purpose,
  }, "private, no-store");
}

async function publicLogo(context: Context<AppEnvironment>): Promise<Response> {
  const file = await context.env.DB.prepare(
    `SELECT f.r2_key, f.original_name, f.mime, f.size_bytes, f.purpose
     FROM academy_profile AS p
     INNER JOIN files AS f ON f.id = p.logo_file_id
     WHERE p.id = 1 AND f.status = 'active' AND f.purpose = 'logo' LIMIT 1`,
  ).first<FileLookup>();
  if (!file) throw new ApiError("NOT_FOUND", "Academy logo not found");
  return streamStoredFile(context, file, "public, max-age=300");
}

export function registerFileRoutes(app: Hono<AppEnvironment>): void {
  app.post("/api/v1/files", requireAuth, async (context) => {
    const user = authenticatedUser(context);
    const limited = await enforceRateLimit(
      context,
      `files:user:${user.id}`,
      60,
      USER_RATE_WINDOW_MS,
    );
    if (limited) return limited;
    return uploadFile(context);
  });
  app.get("/api/v1/files/:id/content", requireAuth, privateFileContent);
  app.get("/api/v1/public/branding/logo", publicLogo);
}
