import { SELF } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { prefixedUlid } from "../../../shared/ids.js";
import { hashPassword } from "../../../shared/password.js";
import { createSession } from "../src/auth.js";
import { removeDeletingFile, sweepR2Files } from "../src/files/service.js";
import {
  database, files, getFixtures, testOrigin, testPassword, testPepper,
} from "./helpers/fixtures.js";
import { expectRoleMatrix, type MatrixActor, type RoleMatrixStatuses } from "./helpers/role-matrix.js";

const signedIn: RoleMatrixStatuses = {
  unauthenticated: 401, admin: 200, teacher: 200, student: 200,
};

function actor(role: "admin" | "teacher" | "student"): MatrixActor {
  const found = getFixtures().actors.find((item) => item.role === role);
  if (!found) throw new Error(`Missing ${role} fixture`);
  return found;
}

function apiRequest(
  path: string,
  who: MatrixActor = { role: "unauthenticated" },
  options: { method?: string; body?: unknown } = {},
): Promise<Response> {
  const headers = new Headers({ Origin: testOrigin });
  if (who.cookie) headers.set("Cookie", who.cookie);
  if (options.body !== undefined) headers.set("Content-Type", "application/json");
  return SELF.fetch(`${testOrigin}${path}`, {
    method: options.method ?? "GET",
    headers,
    ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
  });
}

function createFile(bytes: Uint8Array, name: string, type: string): File {
  const buffer = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(buffer).set(bytes);
  return new File([buffer], name, { type });
}

function uploadRequest(file: File, purpose: string, who: MatrixActor): Promise<Response> {
  const form = new FormData();
  form.set("file", file);
  form.set("purpose", purpose);
  const headers = new Headers({ Origin: testOrigin });
  if (who.cookie) headers.set("Cookie", who.cookie);
  return SELF.fetch(`${testOrigin}/api/v1/files`, {
    method: "POST",
    headers,
    body: form,
  });
}

function pdfFile(name = "lesson.pdf", contents = [0x25, 0x50, 0x44, 0x46, 0x2d, 0x31]): File {
  return createFile(new Uint8Array(contents), name, "application/pdf");
}

function pngFile(name = "mark.png", contents = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x01]): File {
  return createFile(new Uint8Array(contents), name, "image/png");
}

async function responseData<T>(response: Response): Promise<T> {
  const body = await response.json() as { data: T };
  return body.data;
}

async function upload(file: File, purpose: string, who = actor("admin")): Promise<{
  id: string; name: string; mime: string; sizeBytes: number; purpose: string;
}> {
  const response = await uploadRequest(file, purpose, who);
  expect(response.status).toBe(201);
  return responseData(response);
}

async function createNote(values: Record<string, unknown>, who = actor("admin")) {
  return apiRequest("/api/v1/notes", who, { method: "POST", body: values });
}

describe("B6 private file storage and notes APIs", () => {
  it("keeps multipart uploads under their own limit instead of the JSON body limit", async () => {
    const payload = new Uint8Array(1024 * 1024 + 1).fill(0x61);
    const response = await uploadRequest(
      createFile(payload, "large-note.txt", "text/plain"),
      "note_attachment",
      actor("admin"),
    );

    expect(response.status).toBe(201);
  });

  it("validates file type, magic bytes, emptiness, purpose roles, and per-purpose size limits", async () => {
    expect((await uploadRequest(
      createFile(new Uint8Array([0x4d, 0x5a, 0x00]), "renamed.pdf", "application/pdf"),
      "note_attachment",
      actor("admin"),
    )).status).toBe(400);
    expect((await uploadRequest(
      new File([], "empty.pdf", { type: "application/pdf" }),
      "note_attachment",
      actor("admin"),
    )).status).toBe(400);
    expect((await uploadRequest(
      createFile(new Uint8Array([0xff, 0x00]), "invalid.txt", "text/plain"),
      "note_attachment",
      actor("admin"),
    )).status).toBe(400);

    const oversized = [
      { purpose: "note_attachment", limit: 25 * 1024 * 1024, file: (bytes: Uint8Array) => createFile(bytes, "large.pdf", "application/pdf") },
      { purpose: "exam_attachment", limit: 5 * 1024 * 1024, file: (bytes: Uint8Array) => createFile(bytes, "large.pdf", "application/pdf") },
      { purpose: "logo", limit: 1024 * 1024, file: (bytes: Uint8Array) => createFile(bytes, "large.png", "image/png") },
      { purpose: "fee_qr", limit: 1024 * 1024, file: (bytes: Uint8Array) => createFile(bytes, "large.png", "image/png") },
      { purpose: "student_photo", limit: 1024 * 1024, file: (bytes: Uint8Array) => createFile(bytes, "large.png", "image/png") },
    ];
    for (const item of oversized) {
      const bytes = new Uint8Array(item.limit + 1);
      expect((await uploadRequest(item.file(bytes), item.purpose, actor("admin"))).status).toBe(400);
    }

    const allowed = pdfFile();
    await expectRoleMatrix(getFixtures().actors, {
      unauthenticated: 401, admin: 201, teacher: 201, student: 404,
    }, (who) => uploadRequest(allowed, "note_attachment", who));
    await expectRoleMatrix(getFixtures().actors, {
      unauthenticated: 401, admin: 201, teacher: 404, student: 404,
    }, (who) => uploadRequest(pngFile(), "logo", who));
    for (const purpose of ["fee_qr", "student_photo"]) {
      await expectRoleMatrix(getFixtures().actors, {
        unauthenticated: 401, admin: 201, teacher: 404, student: 404,
      }, (who) => uploadRequest(pngFile(), purpose, who));
    }
  }, 30_000);

  it("keeps R2 keys private and random, and applies authorized streaming headers", async () => {
    const file = await upload(pdfFile("Original lesson.pdf"), "note_attachment");
    const databaseFile = await database.prepare(
      "SELECT r2_key AS r2Key, sha256, status FROM files WHERE id = ?",
    ).bind(file.id).first<{ r2Key: string; sha256: string; status: string }>();
    expect(databaseFile).toMatchObject({
      r2Key: expect.stringMatching(/^files\/\d{4}\/fil_/),
      status: "pending",
    });
    if (!databaseFile) throw new Error("Uploaded file row is missing");
    expect(databaseFile.r2Key).not.toContain("Original lesson.pdf");
    expect(databaseFile?.sha256).toMatch(/^[a-f0-9]{64}$/);

    const fileUrl = `/api/v1/files/${file.id}/content`;
    const pending = await apiRequest(fileUrl, actor("admin"));
    expect(pending.status).toBe(200);
    expect(pending.headers.get("content-type")).toBe("application/pdf");
    expect(pending.headers.get("x-content-type-options")).toBe("nosniff");
    expect(pending.headers.get("cache-control")).toBe("private, no-store");
    expect(pending.headers.get("content-disposition")).toContain("attachment");
    const storedObject = await files.get(databaseFile.r2Key);
    if (!storedObject) throw new Error("Uploaded R2 object is missing");
    expect(await pending.arrayBuffer()).toEqual(await storedObject.arrayBuffer());
    expect((await apiRequest(fileUrl, actor("teacher"))).status).toBe(404);
    expect((await apiRequest(fileUrl, actor("student"))).status).toBe(404);
  });

  it("scopes notes and attachments by role and publication, and supports pagination and filters", async () => {
    const attachment = await upload(pdfFile(), "note_attachment");
    const draftResponse = await createNote({
      title: "Draft lesson",
      subject: "Mathematics",
      description: "Not yet published",
      status: "Draft",
      fileId: attachment.id,
    });

    expect(draftResponse.status).toBe(201);
    const draft = await responseData<{ id: string; canManage: boolean; file: { id: string; name: string } }>(draftResponse);
    expect(draft.file).toMatchObject({ id: attachment.id, name: "lesson.pdf" });
    expect(draft.canManage).toBe(true);

    const other = await createNote({
      title: "Public lesson",
      subject: "Science",
      description: "Published notes",
      status: "Published",
    });
    expect(other.status).toBe(201);
    const otherId = (await responseData<{ id: string }>(other)).id;
    expect((await apiRequest("/api/v1/notes", actor("student"))).status).toBe(200);
    expect((await responseData<Array<{ id: string }>>(await apiRequest("/api/v1/notes", actor("student")))))
      .toEqual([]);
    expect((await apiRequest(`/api/v1/notes/${draft.id}`, actor("student"))).status).toBe(404);
    expect((await apiRequest(`/api/v1/notes/${draft.id}/publication`, actor("student"), {
      method: "PATCH", body: { published: true },
    })).status).toBe(404);
    expect((await apiRequest(`/api/v1/notes/${draft.id}`, actor("teacher"))).status).toBe(404);

    const publish = await apiRequest(`/api/v1/notes/${draft.id}/publication`, actor("admin"), {
      method: "PATCH", body: { published: true },
    });
    expect(publish.status).toBe(200);
    const studentList = await apiRequest("/api/v1/notes?status=Published&subject=Mathematics&page=1&pageSize=1", actor("student"));
    expect(studentList.status).toBe(200);
    const listed = await studentList.json() as {
      data: Array<{ id: string; file: { id: string } | null }>;
      meta: { total: number; page: number; pageSize: number };
    };
    expect(listed.data).toMatchObject([{ id: draft.id, file: { id: attachment.id } }]);
    expect(listed.meta).toMatchObject({ total: 1, page: 1, pageSize: 1 });
    const studentNoteResponse = await apiRequest(`/api/v1/notes/${draft.id}`, actor("student"));
    expect(studentNoteResponse.status).toBe(200);
    await expect(studentNoteResponse.json()).resolves.toMatchObject({ data: { canManage: false } });
    const attachmentRead = await apiRequest(`/api/v1/files/${attachment.id}/content`, actor("student"));
    expect(attachmentRead.status).toBe(200);
    expect(attachmentRead.headers.get("content-disposition")).toContain("attachment");
    await attachmentRead.arrayBuffer();

    await expectRoleMatrix(getFixtures().actors, signedIn, (who) =>
      apiRequest("/api/v1/notes?page=1&pageSize=1&sort=title:asc", who));
    expect((await apiRequest(`/api/v1/notes/${draft.id}`, actor("teacher"))).status).toBe(200);
    expect((await apiRequest(`/api/v1/notes/${otherId}`, actor("teacher"), {
      method: "PUT", body: { title: "Unauthorized edit" },
    })).status).toBe(404);
    expect((await apiRequest(`/api/v1/notes/${draft.id}/publication`, actor("teacher"), {
      method: "PATCH", body: { published: false },
    })).status).toBe(404);

    const teacherFile = await upload(pdfFile("teacher.pdf"), "note_attachment", actor("teacher"));
    const teacherNoteResponse = await createNote({
      title: "Teacher's own note",
      subject: "Mathematics",
      description: "Owned by the teacher",
      fileId: teacherFile.id,
    }, actor("teacher"));
    expect(teacherNoteResponse.status).toBe(201);
    const teacherNote = await responseData<{ id: string; canManage: boolean }>(teacherNoteResponse);
    expect(teacherNote.canManage).toBe(true);
    expect((await apiRequest(`/api/v1/notes/${teacherNote.id}`, actor("teacher"), {
      method: "PUT", body: { title: "Updated teacher note" },
    })).status).toBe(200);
    expect((await apiRequest(`/api/v1/notes/${teacherNote.id}/publication`, actor("teacher"), {
      method: "PATCH", body: { published: true },
    })).status).toBe(200);
  });

  it("allows exam attachment downloads only for admins, owning teachers, and eligible attempts", async () => {
    const fixtures = getFixtures();
    const attachment = await upload(pdfFile("exam.pdf"), "exam_attachment", actor("admin"));
    const created = await apiRequest("/api/v1/exams", actor("admin"), {
      method: "POST",
      body: {
        title: "Attachment scope exam",
        subject: "Mathematics",
        scheduledAt: new Date(Date.now() - 60_000).toISOString(),
        closesAt: new Date(Date.now() + 60 * 60_000).toISOString(),
        durationMinutes: 45,
        batchIds: [fixtures.batchId],
        attachmentFileId: attachment.id,
      },
    });
    expect(created.status).toBe(201);
    const exam = await responseData<{ id: string }>(created);
    await database.prepare("UPDATE exams SET created_by = ? WHERE id = ?")
      .bind(getFixtures().users.teacher.id, exam.id).run();
    expect((await apiRequest(`/api/v1/exams/${exam.id}/questions`, actor("teacher"), {
      method: "PUT",
      body: { questions: [{ text: "Question?", options: ["A", "B"], correctIndex: 0 }] },
    })).status).toBe(200);
    expect((await apiRequest(`/api/v1/exams/${exam.id}/status`, actor("teacher"), {
      method: "POST", body: { status: "Scheduled" },
    })).status).toBe(200);

    const otherTrainerId = prefixedUlid("trn");
    const otherUserId = prefixedUlid("usr");
    const now = new Date().toISOString();
    await database.batch([
      database.prepare(
        `INSERT INTO trainers
         (id, name, specialization, role_title, status, color, created_at, updated_at)
         VALUES (?, 'Non-owning teacher', 'fixture', 'fixture', 'On duty', '#654321', ?, ?)`,
      ).bind(otherTrainerId, now, now),
      database.prepare(
        `INSERT INTO users
         (id, role, login_id, name, password_hash, must_change_password, status,
          student_id, trainer_id, failed_attempts, locked_until, created_at, updated_at)
         VALUES (?, 'teacher', ?, 'Non-owning teacher', ?, 0, 'active', NULL, ?, 0, NULL, ?, ?)`,
      ).bind(
        otherUserId,
        `nonowner-${crypto.randomUUID()}@example.test`,
        await hashPassword(testPassword, testPepper),
        otherTrainerId,
        now,
        now,
      ),
    ]);
    const otherSession = await createSession(database, otherUserId);
    const nonOwner: MatrixActor = {
      role: "teacher",
      userId: otherUserId,
      cookie: `__Host-vasid=${otherSession.token}`,
    };

    const otherBatchId = prefixedUlid("bat");
    const otherStudentId = prefixedUlid("stu");
    const otherStudentUserId = prefixedUlid("usr");
    const otherLoginId = `other-student-${crypto.randomUUID()}@example.test`;
    await database.batch([
      database.prepare(
        `INSERT INTO batches
         (id, name, course_id, trainer_id, schedule_text, created_at, updated_at)
         VALUES (?, 'Other batch', ?, NULL, 'other schedule', ?, ?)`,
      ).bind(otherBatchId, fixtures.courseId, now, now),
      database.prepare(
        `INSERT INTO students
         (id, prn, name, phone, course_id, batch_id, joined_on, created_at, updated_at)
         VALUES (?, ?, 'Other batch student', '1111111111', ?, ?, ?, ?, ?)`,
      ).bind(otherStudentId, `OTHER${crypto.randomUUID()}`, fixtures.courseId, otherBatchId, now.slice(0, 10), now, now),
      database.prepare(
        `INSERT INTO users
         (id, role, login_id, name, password_hash, must_change_password, status,
          student_id, trainer_id, failed_attempts, locked_until, created_at, updated_at)
         VALUES (?, 'student', ?, 'Other batch student', ?, 0, 'active', ?, NULL, 0, NULL, ?, ?)`,
      ).bind(
        otherStudentUserId,
        otherLoginId,
        await hashPassword(testPassword, testPepper),
        otherStudentId,
        now,
        now,
      ),
      database.prepare(
        `INSERT INTO exam_attempts
         (id, exam_id, student_id, started_at, deadline_at, status, score, total,
          violation_count, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 'InProgress', NULL, NULL, 0, ?, ?)`,
      ).bind(
        prefixedUlid("att"),
        exam.id,
        otherStudentId,
        now,
        new Date(Date.now() + 60 * 60_000).toISOString(),
        now,
        now,
      ),
    ]);
    const otherStudentSession = await createSession(database, otherStudentUserId);
    const otherBatchStudent: MatrixActor = {
      role: "student",
      userId: otherStudentUserId,
      loginId: otherLoginId,
      cookie: `__Host-vasid=${otherStudentSession.token}`,
    };

    const contentPath = `/api/v1/files/${attachment.id}/content`;
    const readContent = async (who: MatrixActor): Promise<Response> => {
      const response = await apiRequest(contentPath, who);
      if (response.status === 200) await response.arrayBuffer();
      return response;
    };
    await expectRoleMatrix(
      [...fixtures.actors, otherBatchStudent],
      { unauthenticated: 401, admin: 200, teacher: 200, student: 404 },
      readContent,
    );
    expect((await readContent(nonOwner)).status).toBe(404);

    const started = await apiRequest(`/api/v1/exams/${exam.id}/start`, actor("student"), {
      method: "POST",
    });
    expect(started.status).toBe(201);
    expect((await readContent(actor("student"))).status).toBe(200);
    const { attemptId } = await responseData<{ attemptId: string }>(started);
    expect((await apiRequest(`/api/v1/attempts/${attemptId}/submit`, actor("student"), {
      method: "POST", body: {},
    })).status).toBe(200);
    expect((await readContent(actor("student"))).status).toBe(200);
    expect((await readContent(otherBatchStudent)).status).toBe(404);
    expect((await readContent(nonOwner)).status).toBe(404);
  });

  it("activates attached files, marks replaced files for cleanup, and deletes note objects", async () => {
    const original = await upload(pdfFile("one.pdf"), "note_attachment");
    const replacement = await upload(pdfFile("two.pdf"), "note_attachment");
    const created = await createNote({
      title: "File lifecycle",
      subject: "History",
      description: "File replacement and deletion",
      status: "Draft",
      fileId: original.id,
    });
    const note = await responseData<{ id: string }>(created);
    expect((await createNote({
      title: "Duplicate file attachment",
      subject: "History",
      description: "An active file cannot be reused",
      fileId: original.id,
    })).status).toBe(400);
    const originalRow = await database.prepare(
      "SELECT r2_key AS r2Key FROM files WHERE id = ?",
    ).bind(original.id).first<{ r2Key: string }>();
    expect((await database.prepare("SELECT status FROM files WHERE id = ?").bind(original.id)
      .first<{ status: string }>())?.status).toBe("active");

    expect((await apiRequest(`/api/v1/notes/${note.id}`, actor("admin"), {
      method: "PUT", body: { fileId: replacement.id },
    })).status).toBe(200);
    expect((await database.prepare("SELECT status FROM files WHERE id = ?").bind(original.id)
      .first<{ status: string }>())?.status).toBe("deleting");
    expect((await database.prepare("SELECT status FROM files WHERE id = ?").bind(replacement.id)
      .first<{ status: string }>())?.status).toBe("active");

    await sweepR2Files(database, files, new Date());
    expect(await files.get(originalRow!.r2Key)).toBeNull();
    expect((await database.prepare("SELECT id FROM files WHERE id = ?").bind(original.id)
      .first<{ id: string }>())).toBeNull();

    const replacementRow = await database.prepare(
      "SELECT r2_key AS r2Key FROM files WHERE id = ?",
    ).bind(replacement.id).first<{ r2Key: string }>();
    expect((await apiRequest(`/api/v1/notes/${note.id}`, actor("admin"), {
      method: "DELETE",
    })).status).toBe(204);
    expect(await files.get(replacementRow!.r2Key)).toBeNull();
    expect((await database.prepare("SELECT id FROM files WHERE id = ?").bind(replacement.id)
      .first<{ id: string }>())).toBeNull();
  });

  it("serves only attached branding images and enforces logo and fee QR access", async () => {
    const logo = await upload(pngFile("academy-logo.png"), "logo");
    const qr = await upload(pngFile("fee-qr.png"), "fee_qr");
    expect((await apiRequest("/api/v1/public/branding/logo")).status).toBe(404);
    const admin = actor("admin");
    const profileUpdate = await apiRequest("/api/v1/academy-profile", admin, {
      method: "PUT",
      body: {
        name: "Shaurya Career Academy",
        subtitle: "",
        address: "",
        phone: "",
        email: "hello@example.test",
        logoFileId: logo.id,
        feeQrFileId: qr.id,
      },
    });
    expect(profileUpdate.status).toBe(200);
    const branding = await apiRequest("/api/v1/public/branding");
    await expect(branding.json()).resolves.toMatchObject({ data: { hasLogo: true } });
    const publicLogo = await apiRequest("/api/v1/public/branding/logo");
    expect(publicLogo.status).toBe(200);
    expect(publicLogo.headers.get("content-type")).toBe("image/png");
    expect(publicLogo.headers.get("cache-control")).toBe("public, max-age=300");
    expect(publicLogo.headers.get("content-disposition")).toBe("inline");
    await publicLogo.arrayBuffer();

    await expectRoleMatrix(getFixtures().actors, signedIn, async (who) => {
      const response = await apiRequest(`/api/v1/files/${logo.id}/content`, who);
      if (response.status === 200) await response.arrayBuffer();
      return response;
    });
    await expectRoleMatrix(getFixtures().actors, {
      unauthenticated: 401, admin: 200, teacher: 404, student: 200,
    }, async (who) => {
      const response = await apiRequest(`/api/v1/files/${qr.id}/content`, who);
      if (response.status === 200) await response.arrayBuffer();
      return response;
    });

    const newLogo = await upload(pngFile("replacement.png", [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x02]), "logo");
    expect((await apiRequest("/api/v1/academy-profile", admin, {
      method: "PUT",
      body: {
        name: "Shaurya Career Academy",
        subtitle: "",
        address: "",
        phone: "",
        email: "hello@example.test",
        logoFileId: newLogo.id,
      },
    })).status).toBe(200);
    expect((await database.prepare("SELECT status FROM files WHERE id = ?").bind(logo.id)
      .first<{ status: string }>())?.status).toBe("deleting");
    expect((await apiRequest(`/api/v1/files/${logo.id}/content`, admin)).status).toBe(404);
  });

  it("accepts student photos only for the matching purpose and student scope", async () => {
    const photo = await upload(pngFile("cadet.png"), "student_photo");
    const { target } = getFixtures();
    const studentId = target.studentId!;
    const update = await apiRequest(`/api/v1/students/${studentId}`, actor("admin"), {
      method: "PUT", body: { photoFileId: photo.id },
    });
    expect(update.status).toBe(200);
    expect(await responseData<{ photoFileId: string }>(update)).toMatchObject({ photoFileId: photo.id });
    await expectRoleMatrix(getFixtures().actors, {
      unauthenticated: 401, admin: 200, teacher: 200, student: 404,
    }, async (who) => {
      const response = await apiRequest(`/api/v1/files/${photo.id}/content`, who);
      if (response.status === 200) await response.arrayBuffer();
      return response;
    });
    const targetActor: MatrixActor = { role: "student", cookie: target.cookie };
    const targetResponse = await apiRequest(`/api/v1/files/${photo.id}/content`, targetActor);
    expect(targetResponse.status).toBe(200);
    await targetResponse.arrayBuffer();

    expect((await apiRequest(`/api/v1/students/${studentId}`, actor("admin"), {
      method: "PUT", body: { photoFileId: "fil_wrong" },
    })).status).toBe(400);
  });

  it("deletes old pending objects in bounded batches and retains failed deletes for retry", async () => {
    const { users } = getFixtures();
    const now = new Date();
    const old = new Date(now.getTime() - 2 * 60 * 60 * 1000).toISOString();
    await database.prepare(
      `WITH RECURSIVE sequence(value) AS (
         VALUES (1) UNION ALL SELECT value + 1 FROM sequence WHERE value < 205
       )
       INSERT INTO files
         (id, r2_key, original_name, mime, size_bytes, sha256, purpose, uploaded_by, status, created_at, updated_at)
       SELECT 'sweep-' || value, 'files/2026/sweep-' || value, 'sweep.pdf', 'application/pdf',
         4, lower(hex(randomblob(32))), 'note_attachment', ?, 'pending', ?, ? FROM sequence`,
    ).bind(users.admin.id, old, old).run();
    let deleteCount = 0;
    const countingBucket: Pick<R2Bucket, "delete"> = {
      delete: async () => { deleteCount += 1; },
    };
    await sweepR2Files(database, countingBucket, now);
    expect(deleteCount).toBe(200);
    const remaining = await database.prepare(
      "SELECT COUNT(*) AS count FROM files WHERE id LIKE 'sweep-%'",
    ).first<{ count: number }>();
    expect(remaining?.count).toBe(5);

    const file = await upload(pdfFile("retry.pdf"), "note_attachment");
    const row = await database.prepare(
      "SELECT r2_key AS r2Key FROM files WHERE id = ?",
    ).bind(file.id).first<{ r2Key: string }>();
    await database.prepare("UPDATE files SET status = 'deleting' WHERE id = ?").bind(file.id).run();
    const failingBucket: Pick<R2Bucket, "delete"> = {
      delete: async () => { throw new Error("simulated R2 failure"); },
    };
    expect(await removeDeletingFile(database, failingBucket, { id: file.id, r2Key: row!.r2Key }))
      .toBe(false);
    expect((await database.prepare("SELECT status FROM files WHERE id = ?").bind(file.id)
      .first<{ status: string }>())?.status).toBe("deleting");
  });
});
