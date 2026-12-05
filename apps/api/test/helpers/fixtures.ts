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
}

let passwordHashPromise: Promise<string> | undefined;
type TestFixtures = Awaited<ReturnType<typeof resetDatabaseAndCreateUsers>>;
let currentFixtures: TestFixtures | undefined;

export const database = workerEnv.DB;

export async function resetDatabaseAndCreateUsers(): Promise<{
  actors: MatrixActor[];
  users: Record<Exclude<MatrixRole, "unauthenticated">, TestUser>;
  target: TestUser;
}> {
  await database.batch([
    database.prepare("DELETE FROM sessions"),
    database.prepare("DELETE FROM users"),
    database
      .prepare(
        `UPDATE academy_profile SET name = 'Shaurya Career Academy', subtitle = '',
         address = '', phone = '', email = '',
         settings = '{"resultThresholds":{"excellent":85,"good":60}}', updated_at = ?
         WHERE id = 1`,
      )
      .bind(new Date().toISOString()),
  ]);
  const passwordHash =
    await (passwordHashPromise ??= hashPassword(testPassword, testPepper));

  async function createUser(
    role: Exclude<MatrixRole, "unauthenticated">,
    loginId: string,
  ): Promise<TestUser> {
    const id = prefixedUlid("usr");
    const now = new Date().toISOString();
    const name = `${role} user`;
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
        role === "student" ? "student-123" : null,
        role === "teacher" ? "trainer-456" : null,
        now,
        now,
      )
      .run();
    const { token } = await createSession(database, id);
    return { id, role, loginId, name, token, cookie: `__Host-vasid=${token}` };
  }

  const users = {
    admin: await createUser("admin", `admin-${crypto.randomUUID()}@example.test`),
    teacher: await createUser("teacher", `teacher-${crypto.randomUUID()}@example.test`),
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
  return { actors, users, target };
}

beforeEach(async () => {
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
