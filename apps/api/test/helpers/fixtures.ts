import { applyD1Migrations, env as workerEnv } from "cloudflare:test";
import { beforeEach } from "vitest";
import { prefixedUlid } from "../../../../shared/ids.js";
import { hashPassword } from "../../../../shared/password.js";
import type { WorkerBindings } from "../../src/bindings.js";
import { createSession } from "../../src/auth.js";
import type { MatrixActor, MatrixRole } from "./role-matrix.js";

declare module "cloudflare:test" {
  interface ProvidedEnv extends WorkerBindings {
    TEST_MIGRATIONS: string;
  }
}

export const testPassword = "correct-horse-17";
export const testPepper = "vitest-only-pepper";
export const testOrigin = "https://shauryaacademy.primesolutions.app";

export interface TestUser {
  id: string;
  role: Exclude<MatrixRole, "unauthenticated">;
  loginId: string;
  name: string;
  token: string;
  cookie: string;
  studentId?: string;
  trainerId?: string;
}

let passwordHashPromise: Promise<string> | undefined;
type TestFixtures = Awaited<ReturnType<typeof resetDatabaseAndCreateUsers>>;
let currentFixtures: TestFixtures | undefined;

export const database = workerEnv.DB;
export const files = workerEnv.FILES;

async function clearTestFiles(): Promise<void> {
  let cursor: string | undefined;
  do {
    const page = await workerEnv.FILES.list(cursor ? { cursor } : { limit: 1000 });
    await Promise.all(page.objects.map((object) => workerEnv.FILES.delete(object.key)));
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
}

export async function resetDatabaseAndCreateUsers(): Promise<{
  actors: MatrixActor[];
  users: Record<Exclude<MatrixRole, "unauthenticated">, TestUser>;
  target: TestUser;
  courseId: string;
  trainerId: string;
  batchId: string;
}> {
  await database.batch([
    database.prepare("DELETE FROM rate_limits"),
    database.prepare("DELETE FROM sessions"),
    database.prepare("DELETE FROM notes"),
    database.prepare("DELETE FROM results"),
    database.prepare("DELETE FROM exam_answers"),
    database.prepare("DELETE FROM exam_attempts"),
    database.prepare("DELETE FROM exam_approval_requests"),
    database.prepare("DELETE FROM exam_questions"),
    database.prepare("DELETE FROM exam_batches"),
    database.prepare("DELETE FROM exams"),
    database.prepare("DELETE FROM attendance"),
    database.prepare("DELETE FROM ground_logs"),
    database.prepare("DELETE FROM student_selections"),
    database.prepare("DELETE FROM prime_exams"),
    database.prepare("DELETE FROM prime_academies"),
    database.prepare("DELETE FROM academy_connector_invitations"),
    database.prepare(
      "UPDATE ground_targets SET run100m_max_s = NULL, run1600m_max_s = NULL, shot_put_min_m = NULL, updated_by = NULL, updated_at = NULL WHERE id = 1",
    ),
    database.prepare("DELETE FROM payments"),
    database.prepare("DELETE FROM fee_charges"),
    database.prepare("DELETE FROM student_fee_services"),
    database.prepare("UPDATE fee_service_rates SET monthly_amount_paise = 0, updated_by = NULL, updated_at = CURRENT_TIMESTAMP"),
    database.prepare("UPDATE fee_plan_defaults SET other_fee_paise = 0, updated_by = NULL, updated_at = CURRENT_TIMESTAMP"),
    database.prepare("DELETE FROM admissions"),
    database.prepare("DELETE FROM fee_plans"),
    database.prepare("DELETE FROM notices"),
    database.prepare("DELETE FROM timetable_entries"),
    database.prepare("DELETE FROM facilities"),
    database.prepare("DELETE FROM students"),
    database.prepare("DELETE FROM batches"),
    database.prepare("DELETE FROM trainers"),
    database.prepare("DELETE FROM courses"),
    database.prepare("DELETE FROM files"),
    database.prepare("DELETE FROM users"),
    database.prepare("UPDATE counters SET value = 0 WHERE key = 'prn'"),
    database.prepare("UPDATE counters SET value = 0 WHERE key = 'adm'"),
    database.prepare("DELETE FROM counters WHERE key LIKE 'receipt:%'"),
    database
      .prepare(
        `UPDATE academy_profile SET name = 'Shaurya Career Academy', subtitle = '',
         address = '', phone = '', email = '',
         logo_file_id = NULL, fee_qr_file_id = NULL,
         settings = '{"resultThresholds":{"excellent":85,"good":60}}', updated_at = ?
         WHERE id = 1`,
      )
      .bind(new Date().toISOString()),
  ]);
  const passwordHash =
    await (passwordHashPromise ??= hashPassword(testPassword, testPepper));
  const now = new Date().toISOString();
  const courseId = prefixedUlid("crs");
  const trainerId = prefixedUlid("trn");
  const batchId = prefixedUlid("bat");
  await database.batch([
    database.prepare(
      "INSERT INTO courses (id, name, created_at, updated_at) VALUES (?, 'Fixture course', ?, ?)",
    ).bind(courseId, now, now),
    database.prepare(
      `INSERT INTO trainers
       (id, name, specialization, role_title, status, color, created_at, updated_at)
       VALUES (?, 'Fixture teacher', 'fixture', 'fixture', 'On duty', '#123456', ?, ?)`,
    ).bind(trainerId, now, now),
    database.prepare(
      `INSERT INTO batches
       (id, name, course_id, trainer_id, schedule_text, created_at, updated_at)
       VALUES (?, 'Fixture batch', ?, ?, 'fixture schedule', ?, ?)`,
    ).bind(batchId, courseId, trainerId, now, now),
  ]);

  async function createUser(
    role: Exclude<MatrixRole, "unauthenticated">,
    loginId: string,
    linkedTrainerId?: string,
  ): Promise<TestUser> {
    const id = prefixedUlid("usr");
    const now = new Date().toISOString();
    const name = `${role} user`;
    let studentId: string | null = null;
    let trainerId: string | null = null;
    if (role === "teacher") {
      trainerId = linkedTrainerId ?? null;
    } else if (role === "student") {
      studentId = prefixedUlid("stu");
      await database.prepare(
        `INSERT INTO students
         (id, prn, name, phone, course_id, batch_id, joined_on, created_at, updated_at)
         VALUES (?, ?, ?, '0000000000', ?, ?, ?, ?, ?)`,
      ).bind(studentId, `TEST${crypto.randomUUID()}`, name, courseId, batchId, now.slice(0, 10), now, now).run();
    }
    await database
      .prepare(
        `INSERT INTO users
         (id, role, login_id, name, password_hash, must_change_password, status,
          student_id, trainer_id, failed_attempts, locked_until, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 0, 'active', ?, ?, 0, NULL, ?, ?)`,
      )
      .bind(
        id,
        role,
        loginId,
        name,
        passwordHash,
        studentId,
        trainerId,
        now,
        now,
      )
      .run();
    const { token } = await createSession(database, id);
    return {
      id, role, loginId, name, token, cookie: `__Host-vasid=${token}`,
      ...(studentId ? { studentId } : {}),
      ...(trainerId ? { trainerId } : {}),
    };
  }

  const users = {
    admin: await createUser("admin", `admin-${crypto.randomUUID()}@example.test`),
    teacher: await createUser("teacher", `teacher-${crypto.randomUUID()}@example.test`, trainerId),
    student: await createUser("student", `student-${crypto.randomUUID()}@example.test`),
  };
  const target = await createUser("student", `target-${crypto.randomUUID()}@example.test`);
  const actors: MatrixActor[] = [
    { role: "unauthenticated" },
    ...Object.values(users).map((user) => ({
      role: user.role,
      userId: user.id,
      loginId: user.loginId,
      cookie: user.cookie,
    })),
  ];
  return { actors, users, target, courseId, trainerId, batchId };
}

beforeEach(async () => {
  await clearTestFiles();
  await applyD1Migrations(
    workerEnv.DB,
    JSON.parse(workerEnv.TEST_MIGRATIONS),
  );
  currentFixtures = await resetDatabaseAndCreateUsers();
});

export function getFixtures(): TestFixtures {
  if (!currentFixtures) throw new Error("Test fixtures have not been initialized");
  return currentFixtures;
}
