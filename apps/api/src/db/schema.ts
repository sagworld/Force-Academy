import { sql } from "drizzle-orm";
import { check, integer, index, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

export const counters = sqliteTable("counters", {
  key: text("key").primaryKey(),
  value: integer("value").notNull(),
});

export const users = sqliteTable(
  "users",
  {
    id: text("id").primaryKey(),
    role: text("role", { enum: ["admin", "teacher", "student"] }).notNull(),
    loginId: text("login_id").notNull(),
    name: text("name").notNull(),
    passwordHash: text("password_hash").notNull(),
    mustChangePassword: integer("must_change_password").notNull().default(0),
    status: text("status", { enum: ["active", "disabled"] }).notNull().default("active"),
    studentId: text("student_id"),
    trainerId: text("trainer_id"),
    failedAttempts: integer("failed_attempts").notNull().default(0),
    lockedUntil: text("locked_until"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    check("users_role_check", sql`${table.role} IN ('admin', 'teacher', 'student')`),
    check("users_must_change_password_check", sql`${table.mustChangePassword} IN (0, 1)`),
    check("users_status_check", sql`${table.status} IN ('active', 'disabled')`),
    check("users_failed_attempts_check", sql`${table.failedAttempts} >= 0`),
    check("users_login_id_lowercase_check", sql`${table.loginId} = lower(${table.loginId})`),
    uniqueIndex("users_login_id_unique").on(table.loginId),
    index("users_role_idx").on(table.role),
    index("users_status_idx").on(table.status),
    index("users_student_id_idx").on(table.studentId),
    index("users_trainer_id_idx").on(table.trainerId),
  ],
);

export const sessions = sqliteTable(
  "sessions",
  {
    id: text("id").primaryKey(),
    tokenHash: text("token_hash").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
    lastSeenAt: text("last_seen_at").notNull(),
    expiresAt: text("expires_at").notNull(),
  },
  (table) => [
    uniqueIndex("sessions_token_hash_unique").on(table.tokenHash),
    index("sessions_user_id_idx").on(table.userId),
    index("sessions_expires_at_idx").on(table.expiresAt),
    index("sessions_last_seen_at_idx").on(table.lastSeenAt),
  ],
);

export const auditLog = sqliteTable(
  "audit_log",
  {
    id: text("id").primaryKey(),
    actorUserId: text("actor_user_id"),
    action: text("action").notNull(),
    entity: text("entity").notNull(),
    entityId: text("entity_id"),
    details: text("details").notNull().default("{}"),
    ip: text("ip"),
    at: text("at").notNull(),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    check("audit_log_details_json_check", sql`json_valid(${table.details})`),
    index("audit_log_actor_user_id_idx").on(table.actorUserId),
    index("audit_log_action_idx").on(table.action),
    index("audit_log_entity_idx").on(table.entity),
    index("audit_log_entity_id_idx").on(table.entityId),
    index("audit_log_at_idx").on(table.at),
  ],
);

export const academyProfile = sqliteTable("academy_profile", {
  id: integer("id").primaryKey(),
  name: text("name").notNull(),
  subtitle: text("subtitle").notNull(),
  address: text("address").notNull(),
  phone: text("phone").notNull(),
  email: text("email").notNull(),
  logoFileId: text("logo_file_id"),
  feeQrFileId: text("fee_qr_file_id"),
  settings: text("settings").notNull().default('{"resultThresholds":{"excellent":85,"good":60}}'),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
}, (table) => [
  check("academy_profile_id_check", sql`${table.id} = 1`),
  check("academy_profile_settings_json_check", sql`json_valid(${table.settings})`),
]);
