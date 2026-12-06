import { prefixedUlid } from "../../../shared/ids.js";
import { generateTemporaryPassword, hashPassword } from "../../../shared/password.js";
import type { AuthenticatedUser } from "./bindings.js";
import { auditInsertStatement } from "./audit.js";

export { generateTemporaryPassword } from "../../../shared/password.js";

export interface CreateUserOptions {
  beforeUserInsert?: D1PreparedStatement[];
  afterUserInsert?: D1PreparedStatement[];
  studentMustExist?: string;
}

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
  options: CreateUserOptions = {},
): Promise<{ userId: string; temporaryPassword: string; userCreated: boolean }> {
  if (!pepper) throw new Error("Password pepper must not be empty");
  const now = new Date().toISOString();
  const temporaryPassword = generateTemporaryPassword();
  const userId = prefixedUlid("usr");
  const passwordHash = await hashPassword(temporaryPassword, pepper);

  const userInsert = database.prepare(
    options.studentMustExist
      ? `INSERT INTO users
          (id, role, login_id, name, password_hash, must_change_password, status,
           student_id, trainer_id, failed_attempts, locked_until, created_at, updated_at)
         SELECT ?, ?, ?, ?, ?, 1, 'active', ?, ?, 0, NULL, ?, ?
         WHERE EXISTS (SELECT 1 FROM students WHERE id = ?)`
      : `INSERT INTO users
          (id, role, login_id, name, password_hash, must_change_password, status,
           student_id, trainer_id, failed_attempts, locked_until, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 1, 'active', ?, ?, 0, NULL, ?, ?)`,
  ).bind(
      userId,
      input.role,
      input.loginId.trim().toLowerCase(),
      input.name.trim(),
      passwordHash,
      input.studentId ?? null,
      input.trainerId ?? null,
      now,
      now,
      ...(options.studentMustExist ? [options.studentMustExist] : []),
    );
  let userCreated = true;
  if (options.beforeUserInsert?.length || options.afterUserInsert?.length) {
    const results = await database.batch([
      ...(options.beforeUserInsert ?? []),
      userInsert,
      ...(options.afterUserInsert ?? []),
    ]);
    userCreated = results[(options.beforeUserInsert ?? []).length]?.meta.changes === 1;
  } else {
    const result = await userInsert.run();
    userCreated = result.meta.changes === 1;
  }

  return { userId, temporaryPassword, userCreated };
}

export async function resetUserPassword(
  database: D1Database,
  input: {
    userId: string;
    actorUserId: string;
    sessionIdToKeep: string;
    pepper: string;
    auditEntity: string;
    auditEntityId: string;
    ip: string | null;
  },
): Promise<string> {
  if (!input.pepper) throw new Error("Password pepper must not be empty");
  const temporaryPassword = generateTemporaryPassword();
  const passwordHash = await hashPassword(temporaryPassword, input.pepper);
  const at = new Date().toISOString();
  const result = await database.batch([
    database.prepare(
      `UPDATE users SET password_hash = ?, must_change_password = 1,
        failed_attempts = 0, locked_until = NULL, updated_at = ? WHERE id = ?`,
    ).bind(passwordHash, at, input.userId),
    database.prepare("DELETE FROM sessions WHERE user_id = ? AND id != ?")
      .bind(input.userId, input.sessionIdToKeep),
    auditInsertStatement(database, {
      actorUserId: input.actorUserId,
      action: "password_reset",
      entity: input.auditEntity,
      entityId: input.auditEntityId,
      ip: input.ip,
      at,
    }),
  ]);
  if (result[0]?.meta.changes !== 1) {
    throw new Error("Target user disappeared during password reset");
  }
  return temporaryPassword;
}
