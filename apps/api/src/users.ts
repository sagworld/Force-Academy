import { prefixedUlid } from "../../../shared/ids.js";
import { generateTemporaryPassword, hashPassword } from "../../../shared/password.js";
import type { AuthenticatedUser } from "./bindings.js";

export { generateTemporaryPassword } from "../../../shared/password.js";

export interface CreateUserInput {
  role: AuthenticatedUser["role"];
  loginId: string;
  name: string;
  studentId?: string | null;
  trainerId?: string | null;
}

export async function createUserWithTempPassword(
  database: D1Database,
  input: CreateUserInput,
  pepper: string,
): Promise<{ userId: string; temporaryPassword: string }> {
  if (!pepper) throw new Error("Password pepper must not be empty");
  const now = new Date().toISOString();
  const temporaryPassword = generateTemporaryPassword();
  const userId = prefixedUlid("usr");
  const passwordHash = await hashPassword(temporaryPassword, pepper);

  await database
    .prepare(
      `INSERT INTO users
        (id, role, login_id, name, password_hash, must_change_password, status,
         student_id, trainer_id, failed_attempts, locked_until, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 1, 'active', ?, ?, 0, NULL, ?, ?)`,
    )
    .bind(
      userId,
      input.role,
      input.loginId.trim().toLowerCase(),
      input.name.trim(),
      passwordHash,
      input.studentId ?? null,
      input.trainerId ?? null,
      now,
      now,
    )
    .run();

  return { userId, temporaryPassword };
}
