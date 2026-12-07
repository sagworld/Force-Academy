import type { AuthenticatedUser } from "../bindings.js";
import { ApiError } from "../errors.js";

export type FilePurpose =
  | "note_attachment"
  | "exam_attachment"
  | "logo"
  | "fee_qr"
  | "student_photo";

export interface StoredFile {
  id: string;
  r2Key: string;
  originalName: string;
  mime: string;
  sizeBytes: number;
  sha256: string;
  purpose: FilePurpose;
  uploadedBy: string;
  status: "pending" | "active" | "deleting";
  createdAt: string;
  updatedAt: string;
}

export function fileDto(file: StoredFile) {
  return {
    id: file.id,
    name: file.originalName,
    mime: file.mime,
    sizeBytes: file.sizeBytes,
    purpose: file.purpose,
  };
}

export async function getStoredFile(database: D1Database, id: string): Promise<StoredFile | null> {
  return database.prepare(
    `SELECT id, r2_key AS r2Key, original_name AS originalName, mime,
      size_bytes AS sizeBytes, sha256, purpose, uploaded_by AS uploadedBy,
      status, created_at AS createdAt, updated_at AS updatedAt
     FROM files WHERE id = ? LIMIT 1`,
  ).bind(id).first<StoredFile>();
}

export async function assertAttachableFile(
  database: D1Database,
  id: string | null,
  purpose: FilePurpose,
  user: AuthenticatedUser,
): Promise<StoredFile | null> {
  if (id === null) return null;
  const file = await getStoredFile(database, id);
  if (!file || file.status !== "pending") {
    throw new ApiError("VALIDATION_ERROR", "The selected file is unavailable");
  }
  if (file.purpose !== purpose) {
    throw new ApiError("VALIDATION_ERROR", "The selected file has the wrong purpose");
  }
  if (file.uploadedBy !== user.id && user.role !== "admin") {
    throw new ApiError("NOT_FOUND", "The selected file is unavailable");
  }
  return file;
}

export function activateFileStatement(
  database: D1Database,
  file: StoredFile,
  at: string,
) {
  return database.prepare(
    `UPDATE files SET status = 'active', updated_at = ?
     WHERE id = ? AND status IN ('pending', 'active')`,
  ).bind(at, file.id);
}

export function markFileDeletingStatement(database: D1Database, id: string, at: string) {
  return database.prepare(
    "UPDATE files SET status = 'deleting', updated_at = ? WHERE id = ? AND status != 'deleting'",
  ).bind(at, id);
}

export async function removeDeletingFile(
  database: D1Database,
  bucket: Pick<R2Bucket, "delete">,
  file: { id: string; r2Key: string },
): Promise<boolean> {
  try {
    await bucket.delete(file.r2Key);
  } catch (error) {
    console.error(JSON.stringify({
      event: "r2_file_cleanup_failed",
      errorName: error instanceof Error ? error.name : "UnknownError",
      errorMessage: error instanceof Error ? error.message : "R2 deletion failed",
    }));
    return false;
  }
  await database.prepare("DELETE FROM files WHERE id = ? AND status = 'deleting'")
    .bind(file.id).run();
  return true;
}

export async function sweepR2Files(
  database: D1Database,
  bucket: Pick<R2Bucket, "delete">,
  now: Date,
): Promise<void> {
  const pendingCutoff = new Date(now.getTime() - 60 * 60 * 1000).toISOString();
  const [pending, deleting] = await Promise.all([
    database.prepare(
      `SELECT id, r2_key AS r2Key FROM files
       WHERE status = 'pending' AND created_at <= ? ORDER BY created_at LIMIT 200`,
    ).bind(pendingCutoff).all<{ id: string; r2Key: string }>(),
    database.prepare(
      `SELECT id, r2_key AS r2Key FROM files
       WHERE status = 'deleting' ORDER BY created_at LIMIT 200`,
    ).all<{ id: string; r2Key: string }>(),
  ]);
  if (!pending.results || !deleting.results) throw new Error("File cleanup query returned incomplete results");
  const at = now.toISOString();

  async function removeObject(file: { id: string; r2Key: string }, transition: boolean): Promise<void> {
    if (transition) {
      const changed = await database.prepare(
        `UPDATE files SET status = 'deleting', updated_at = ?
         WHERE id = ? AND status = 'pending'`,
      ).bind(at, file.id).run();
      if (changed.meta.changes !== 1) return;
    }
    await removeDeletingFile(database, bucket, file);
  }

  for (let offset = 0; offset < pending.results.length; offset += 10) {
    await Promise.all(pending.results.slice(offset, offset + 10)
      .map((file) => removeObject(file, true)));
  }
  for (let offset = 0; offset < deleting.results.length; offset += 10) {
    await Promise.all(deleting.results.slice(offset, offset + 10)
      .map((file) => removeObject(file, false)));
  }
}
