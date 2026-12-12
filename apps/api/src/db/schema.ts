import { asc, desc, sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  real,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";

export const counters = sqliteTable("counters", {
  key: text("key").primaryKey(),
  value: integer("value").notNull(),
});

export const users = sqliteTable(
  "users",
  {
    id: text("id").primaryKey(),
    role: text("role", { enum: ["admin", "teacher", "student"] }).notNull(),
    portalType: text("portal_type", { enum: ["academy", "prime"] }).notNull().default("academy"),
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
    check("users_portal_type_check", sql`${table.portalType} IN ('academy', 'prime')`),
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

export const rateLimits = sqliteTable(
  "rate_limits",
  {
    key: text("key").primaryKey(),
    windowStart: integer("window_start").notNull(),
    count: integer("count").notNull(),
  },
  (table) => [
    check("rate_limits_count_check", sql`${table.count} > 0`),
    index("rate_limits_window_start_idx").on(table.windowStart),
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
  instagramId: text("instagram_id").notNull().default(""),
  academyCode: text("academy_code").notNull().unique(),
  logoFileId: text("logo_file_id"),
  feeQrFileId: text("fee_qr_file_id"),
  settings: text("settings").notNull().default('{"resultThresholds":{"excellent":85,"good":60}}'),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
}, (table) => [
  check("academy_profile_id_check", sql`${table.id} = 1`),
  check("academy_profile_settings_json_check", sql`json_valid(${table.settings})`),
]);

export const courses = sqliteTable("courses", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  defaultFeePaise: integer("default_fee_paise"),
  status: text("status", { enum: ["Active", "Inactive"] }).notNull().default("Active"),
  archivedAt: text("archived_at"),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
}, (table) => [
  check("courses_status_check", sql`${table.status} IN ('Active', 'Inactive')`),
  check("courses_default_fee_paise_check", sql`${table.defaultFeePaise} IS NULL OR ${table.defaultFeePaise} >= 0`),
  uniqueIndex("courses_name_nocase_unique").on(sql`lower(${table.name})`),
  index("courses_status_idx").on(table.status),
  index("courses_archived_at_idx").on(table.archivedAt),
]);

export const trainers = sqliteTable("trainers", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email"),
  phone: text("phone"),
  specialization: text("specialization").notNull(),
  roleTitle: text("role_title").notNull(),
  status: text("status", { enum: ["On duty", "On leave"] }).notNull().default("On duty"),
  color: text("color").notNull(),
  archivedAt: text("archived_at"),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
}, (table) => [
  check("trainers_status_check", sql`${table.status} IN ('On duty', 'On leave')`),
  index("trainers_email_idx").on(table.email),
  index("trainers_name_idx").on(table.name),
  index("trainers_status_idx").on(table.status),
  index("trainers_archived_at_idx").on(table.archivedAt),
]);

export const batches = sqliteTable("batches", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  courseId: text("course_id").notNull().references(() => courses.id, { onDelete: "restrict" }),
  trainerId: text("trainer_id").references(() => trainers.id, { onDelete: "set null" }),
  scheduleText: text("schedule_text").notNull(),
  startTime: text("start_time"),
  endTime: text("end_time"),
  status: text("status", { enum: ["In progress", "Completed"] }).notNull().default("In progress"),
  feePaise: integer("fee_paise"),
  archivedAt: text("archived_at"),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
}, (table) => [
  check("batches_status_check", sql`${table.status} IN ('In progress', 'Completed')`),
  check("batches_fee_paise_check", sql`${table.feePaise} IS NULL OR ${table.feePaise} >= 0`),
  uniqueIndex("batches_name_active_unique").on(sql`lower(${table.name})`)
    .where(sql`${table.archivedAt} IS NULL`),
  index("batches_course_id_idx").on(table.courseId),
  index("batches_trainer_id_idx").on(table.trainerId),
  index("batches_status_idx").on(table.status),
  index("batches_archived_at_idx").on(table.archivedAt),
]);

export const students = sqliteTable("students", {
  id: text("id").primaryKey(),
  prn: text("prn").notNull(),
  name: text("name").notNull(),
  email: text("email"),
  phone: text("phone").notNull(),
  parentPhone: text("parent_phone"),
  courseId: text("course_id").references(() => courses.id, { onDelete: "set null" }),
  batchId: text("batch_id").references(() => batches.id, { onDelete: "set null" }),
  status: text("status", { enum: ["Active", "Inactive"] }).notNull().default("Active"),
  photoFileId: text("photo_file_id"),
  joinedOn: text("joined_on").notNull(),
  archivedAt: text("archived_at"),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
}, (table) => [
  check("students_status_check", sql`${table.status} IN ('Active', 'Inactive')`),
  uniqueIndex("students_prn_unique").on(sql`lower(${table.prn})`),
  index("students_name_idx").on(table.name),
  index("students_email_idx").on(table.email),
  index("students_course_id_idx").on(table.courseId),
  index("students_batch_id_idx").on(table.batchId),
  index("students_status_idx").on(table.status),
  index("students_joined_on_idx").on(table.joinedOn),
  index("students_archived_at_idx").on(table.archivedAt),
]);

export const studentSelections = sqliteTable(
  "student_selections",
  {
    id: text("id").primaryKey(),
    studentId: text("student_id").notNull().references(() => students.id, { onDelete: "cascade" }),
    post: text("post").notNull(),
    createdBy: text("created_by").notNull().references(() => users.id, { onDelete: "restrict" }),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    uniqueIndex("student_selections_student_post_unique").on(table.studentId, sql`lower(${table.post})`),
    index("student_selections_created_at_idx").on(desc(table.createdAt), asc(table.id)),
  ],
);

export const admissions = sqliteTable("admissions", {
  id: text("id").primaryKey(),
  code: text("code").notNull(),
  name: text("name").notNull(),
  phone: text("phone").notNull(),
  email: text("email"),
  parentPhone: text("parent_phone"),
  courseId: text("course_id").references(() => courses.id, { onDelete: "set null" }),
  batchId: text("batch_id").references(() => batches.id, { onDelete: "set null" }),
  courseFeePaise: integer("course_fee_paise"),
  fatherName: text("father_name"),
  motherName: text("mother_name"),
  dateOfBirth: text("date_of_birth"),
  birthPlace: text("birth_place"),
  birthMark: text("birth_mark"),
  gender: text("gender"),
  maritalStatus: text("marital_status"),
  spouseName: text("spouse_name"),
  address: text("address"),
  aadhaarNumber: text("aadhaar_number"),
  casteCategory: text("caste_category"),
  caste: text("caste"),
  education: text("education"),
  educationStream: text("education_stream"),
  heightCm: real("height_cm"),
  weightKg: real("weight_kg"),
  photoFileId: text("photo_file_id"),
  termsAcceptedAt: text("terms_accepted_at"),
  status: text("status", {
    enum: ["New", "Reviewing", "Approved", "Not Approved"],
  }).notNull().default("New"),
  appliedOn: text("applied_on").notNull(),
  studentId: text("student_id").references(() => students.id, { onDelete: "set null" }),
  decidedBy: text("decided_by").references(() => users.id, { onDelete: "set null" }),
  decidedAt: text("decided_at"),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
}, (table) => [
  check(
    "admissions_status_check",
    sql`${table.status} IN ('New', 'Reviewing', 'Approved', 'Not Approved')`,
  ),
  check(
    "admissions_course_fee_paise_check",
    sql`${table.courseFeePaise} IS NULL OR ${table.courseFeePaise} >= 0`,
  ),
  uniqueIndex("admissions_code_unique").on(table.code),
  uniqueIndex("admissions_photo_file_id_unique").on(table.photoFileId),
  index("admissions_status_idx").on(table.status),
  index("admissions_student_id_idx").on(table.studentId),
  index("admissions_course_id_idx").on(table.courseId),
  index("admissions_batch_id_idx").on(table.batchId),
]);

export const feePlans = sqliteTable("fee_plans", {
  studentId: text("student_id").primaryKey()
    .references(() => students.id, { onDelete: "cascade" }),
  totalPaise: integer("total_paise").notNull(),
  updatedBy: text("updated_by").notNull()
    .references(() => users.id, { onDelete: "restrict" }),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
}, (table) => [
  check("fee_plans_total_paise_check", sql`${table.totalPaise} >= 0`),
]);

export const feeDefaults = sqliteTable("fee_defaults", {
  id: text("id").primaryKey(),
  scopeType: text("scope_type", { enum: ["course", "batch"] }).notNull(),
  scopeId: text("scope_id").notNull(),
  category: text("category", { enum: ["course", "mess", "hostel"] }).notNull(),
  amountPaise: integer("amount_paise").notNull(),
  updatedBy: text("updated_by").notNull()
    .references(() => users.id, { onDelete: "restrict" }),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
}, (table) => [
  check("fee_defaults_scope_type_check", sql`${table.scopeType} IN ('course', 'batch')`),
  check("fee_defaults_category_check", sql`${table.category} IN ('course', 'mess', 'hostel')`),
  check("fee_defaults_amount_check", sql`${table.amountPaise} >= 0`),
  uniqueIndex("fee_defaults_scope_category_unique").on(table.scopeType, table.scopeId, table.category),
]);

export const feeCharges = sqliteTable("fee_charges", {
  id: text("id").primaryKey(),
  studentId: text("student_id").notNull()
    .references(() => students.id, { onDelete: "cascade" }),
  category: text("category", {
    enum: ["course", "mess", "hostel", "books", "kit", "other", "legacy"],
  }).notNull(),
  description: text("description").notNull(),
  amountPaise: integer("amount_paise").notNull(),
  periodKey: text("period_key"),
  status: text("status", { enum: ["Active", "Void"] }).notNull().default("Active"),
  voidedBy: text("voided_by").references(() => users.id, { onDelete: "restrict" }),
  voidedAt: text("voided_at"),
  createdBy: text("created_by").notNull()
    .references(() => users.id, { onDelete: "restrict" }),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
}, (table) => [
  check("fee_charges_category_check", sql`${table.category} IN ('course', 'mess', 'hostel', 'books', 'kit', 'other', 'legacy')`),
  check("fee_charges_amount_paise_check", sql`${table.amountPaise} >= 0`),
  check("fee_charges_status_check", sql`${table.status} IN ('Active', 'Void')`),
  uniqueIndex("fee_charges_period_unique").on(table.studentId, table.category, table.periodKey)
    .where(sql`${table.status} = 'Active' AND ${table.periodKey} IS NOT NULL`),
  index("fee_charges_student_status_idx").on(table.studentId, table.status),
  index("fee_charges_period_idx").on(table.periodKey),
]);

export const feeServiceRates = sqliteTable("fee_service_rates", {
  service: text("service", { enum: ["mess", "hostel"] }).primaryKey(),
  monthlyAmountPaise: integer("monthly_amount_paise").notNull().default(0),
  updatedBy: text("updated_by").references(() => users.id, { onDelete: "restrict" }),
  updatedAt: text("updated_at").notNull(),
}, (table) => [
  check("fee_service_rates_amount_check", sql`${table.monthlyAmountPaise} >= 0`),
]);

export const feePlanDefaults = sqliteTable("fee_plan_defaults", {
  id: integer("id").primaryKey(),
  otherFeePaise: integer("other_fee_paise").notNull().default(0),
  updatedBy: text("updated_by").references(() => users.id, { onDelete: "restrict" }),
  updatedAt: text("updated_at").notNull(),
}, (table) => [
  check("fee_plan_defaults_id_check", sql`${table.id} = 1`),
  check("fee_plan_defaults_other_fee_check", sql`${table.otherFeePaise} >= 0`),
]);

export const studentFeeServices = sqliteTable("student_fee_services", {
  studentId: text("student_id").notNull()
    .references(() => students.id, { onDelete: "cascade" }),
  service: text("service", { enum: ["mess", "hostel"] }).notNull(),
  enabled: integer("enabled").notNull().default(0),
  monthlyAmountPaise: integer("monthly_amount_paise").notNull().default(0),
  updatedBy: text("updated_by").notNull()
    .references(() => users.id, { onDelete: "restrict" }),
  updatedAt: text("updated_at").notNull(),
}, (table) => [
  check("student_fee_services_enabled_check", sql`${table.enabled} IN (0, 1)`),
  check("student_fee_services_amount_check", sql`${table.monthlyAmountPaise} >= 0`),
  index("student_fee_services_enabled_idx").on(table.service, table.enabled),
]);

export const payments = sqliteTable(
  "payments",
  {
    id: text("id").primaryKey(),
    studentId: text("student_id").notNull()
      .references(() => students.id, { onDelete: "restrict" }),
    receiptNo: text("receipt_no"),
    amountPaise: integer("amount_paise").notNull(),
    status: text("status", { enum: ["Paid", "Pending", "Overdue", "Void"] }).notNull(),
    paidOn: text("paid_on"),
    dueOn: text("due_on"),
    method: text("method", { enum: ["Cash", "UPI", "Card", "Bank", "Cheque", "Other"] }).notNull(),
    reference: text("reference"),
    description: text("description").notNull(),
    balanceAfterPaise: integer("balance_after_paise"),
    overpaidPaise: integer("overpaid_paise").notNull().default(0),
    idempotencyKey: text("idempotency_key"),
    voidReason: text("void_reason"),
    voidedBy: text("voided_by").references(() => users.id, { onDelete: "restrict" }),
    voidedAt: text("voided_at"),
    createdBy: text("created_by").notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    check("payments_amount_paise_check", sql`${table.amountPaise} > 0`),
    check("payments_status_check", sql`${table.status} IN ('Paid', 'Pending', 'Overdue', 'Void')`),
    check("payments_method_check", sql`${table.method} IN ('Cash', 'UPI', 'Card', 'Bank', 'Cheque', 'Other')`),
    check("payments_balance_after_paise_check", sql`${table.balanceAfterPaise} IS NULL OR ${table.balanceAfterPaise} >= 0`),
    check("payments_overpaid_paise_check", sql`${table.overpaidPaise} >= 0`),
    uniqueIndex("payments_receipt_no_unique").on(table.receiptNo),
    uniqueIndex("payments_idempotency_key_unique").on(table.idempotencyKey),
    index("payments_student_id_idx").on(table.studentId),
    index("payments_status_idx").on(table.status),
    index("payments_paid_on_idx").on(table.paidOn),
    index("payments_created_at_id_idx").on(desc(table.createdAt), asc(table.id)),
  ],
);

export const files = sqliteTable(
  "files",
  {
    id: text("id").primaryKey(),
    r2Key: text("r2_key").notNull(),
    originalName: text("original_name").notNull(),
    mime: text("mime").notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    sha256: text("sha256").notNull(),
    purpose: text("purpose", {
      enum: ["note_attachment", "exam_attachment", "logo", "fee_qr", "student_photo"],
    }).notNull(),
    uploadedBy: text("uploaded_by").notNull().references(() => users.id, { onDelete: "restrict" }),
    status: text("status", { enum: ["pending", "active", "deleting"] }).notNull().default("pending"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    uniqueIndex("files_r2_key_unique").on(table.r2Key),
    check("files_size_bytes_check", sql`${table.sizeBytes} > 0`),
    check(
      "files_purpose_check",
      sql`${table.purpose} IN ('note_attachment', 'exam_attachment', 'logo', 'fee_qr', 'student_photo')`,
    ),
    check("files_status_check", sql`${table.status} IN ('pending', 'active', 'deleting')`),
    index("files_status_idx").on(table.status),
    index("files_created_at_idx").on(table.createdAt),
  ],
);

export const notes = sqliteTable(
  "notes",
  {
    id: text("id").primaryKey(),
    title: text("title").notNull(),
    subject: text("subject").notNull(),
    description: text("description").notNull(),
    status: text("status", { enum: ["Published", "Draft"] }).notNull().default("Draft"),
    fileId: text("file_id").references(() => files.id, { onDelete: "set null" }),
    createdBy: text("created_by").notNull().references(() => users.id, { onDelete: "restrict" }),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    check("notes_status_check", sql`${table.status} IN ('Published', 'Draft')`),
    index("notes_status_idx").on(table.status),
    index("notes_created_by_idx").on(table.createdBy),
    index("notes_file_id_idx").on(table.fileId),
  ],
);

export const exams = sqliteTable("exams", {
  id: text("id").primaryKey(),
  title: text("title").notNull(),
  subject: text("subject").notNull(),
  description: text("description"),
  scheduledAt: text("scheduled_at").notNull(),
  closesAt: text("closes_at"),
  durationMinutes: integer("duration_minutes").notNull(),
  status: text("status", { enum: ["Draft", "Scheduled", "Closed"] }).notNull(),
  attachmentFileId: text("attachment_file_id").references(() => files.id, { onDelete: "set null" }),
  createdBy: text("created_by").notNull().references(() => users.id, { onDelete: "restrict" }),
  archivedAt: text("archived_at"),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
}, (table) => [
  check("exams_status_check", sql`${table.status} IN ('Draft', 'Scheduled', 'Closed')`),
  check("exams_duration_minutes_check", sql`${table.durationMinutes} BETWEEN 1 AND 600`),
  index("exams_status_idx").on(table.status),
  index("exams_scheduled_at_idx").on(table.scheduledAt),
  index("exams_created_by_idx").on(table.createdBy),
  index("exams_attachment_file_id_idx").on(table.attachmentFileId),
  index("exams_archived_at_idx").on(table.archivedAt),
]);

export const examBatches = sqliteTable("exam_batches", {
  examId: text("exam_id").notNull().references(() => exams.id, { onDelete: "cascade" }),
  batchId: text("batch_id").notNull().references(() => batches.id, { onDelete: "restrict" }),
}, (table) => [
  uniqueIndex("exam_batches_exam_batch_unique").on(table.examId, table.batchId),
  index("exam_batches_batch_id_idx").on(table.batchId),
]);

export const examQuestions = sqliteTable("exam_questions", {
  id: text("id").primaryKey(),
  examId: text("exam_id").notNull().references(() => exams.id, { onDelete: "cascade" }),
  position: integer("position").notNull(),
  text: text("text").notNull(),
  options: text("options").notNull(),
  correctIndex: integer("correct_index").notNull(),
  createdAt: text("created_at").notNull(),
}, (table) => [
  uniqueIndex("exam_questions_exam_position_unique").on(table.examId, table.position),
  index("exam_questions_exam_id_idx").on(table.examId),
]);

export const examApprovalRequests = sqliteTable("exam_approval_requests", {
  examId: text("exam_id").primaryKey().references(() => exams.id, { onDelete: "cascade" }),
  externalId: text("external_id").notNull(),
  payloadHash: text("payload_hash").notNull(),
  status: text("status", { enum: ["Pending", "Approved", "Rejected"] }).notNull().default("Pending"),
  decidedBy: text("decided_by").references(() => users.id, { onDelete: "set null" }),
  decisionNote: text("decision_note"),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
}, (table) => [
  uniqueIndex("exam_approval_requests_external_id_unique").on(table.externalId),
  index("exam_approval_requests_status_created_idx").on(table.status, table.createdAt),
]);

export const primeAcademies = sqliteTable("prime_academies", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  baseUrl: text("base_url").notNull(),
  tokenCiphertext: text("token_ciphertext").notNull(),
  active: integer("active").notNull().default(1),
  createdBy: text("created_by").notNull().references(() => users.id, { onDelete: "restrict" }),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
}, (table) => [
  check("prime_academies_active_check", sql`${table.active} IN (0, 1)`),
  index("prime_academies_active_idx").on(table.active),
]);

export const primeExams = sqliteTable("prime_exams", {
  id: text("id").primaryKey(),
  academyId: text("academy_id").notNull().references(() => primeAcademies.id, { onDelete: "restrict" }),
  externalId: text("external_id").notNull(),
  title: text("title").notNull(),
  payload: text("payload").notNull(),
  status: text("status", { enum: ["SendFailed", "PendingApproval", "Approved", "Rejected"] }).notNull(),
  remoteExamId: text("remote_exam_id"),
  lastError: text("last_error"),
  createdBy: text("created_by").notNull().references(() => users.id, { onDelete: "restrict" }),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
}, (table) => [
  uniqueIndex("prime_exams_external_id_unique").on(table.externalId),
  index("prime_exams_academy_created_idx").on(table.academyId, table.createdAt),
  index("prime_exams_status_idx").on(table.status),
]);

export const examAttempts = sqliteTable("exam_attempts", {
  id: text("id").primaryKey(),
  examId: text("exam_id").notNull().references(() => exams.id, { onDelete: "restrict" }),
  studentId: text("student_id").notNull().references(() => students.id, { onDelete: "restrict" }),
  startedAt: text("started_at").notNull(),
  deadlineAt: text("deadline_at").notNull(),
  submittedAt: text("submitted_at"),
  status: text("status", { enum: ["InProgress", "Submitted", "AutoSubmitted"] }).notNull(),
  score: integer("score"),
  total: integer("total"),
  violationCount: integer("violation_count").notNull().default(0),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
}, (table) => [
  uniqueIndex("exam_attempts_exam_student_unique").on(table.examId, table.studentId),
  index("exam_attempts_exam_id_idx").on(table.examId),
  index("exam_attempts_student_id_idx").on(table.studentId),
  index("exam_attempts_status_idx").on(table.status),
]);

export const examAnswers = sqliteTable("exam_answers", {
  attemptId: text("attempt_id").notNull().references(() => examAttempts.id, { onDelete: "cascade" }),
  questionId: text("question_id").notNull().references(() => examQuestions.id, { onDelete: "cascade" }),
  selectedIndex: integer("selected_index"),
}, (table) => [
  uniqueIndex("exam_answers_attempt_question_unique").on(table.attemptId, table.questionId),
  index("exam_answers_question_id_idx").on(table.questionId),
]);

export const results = sqliteTable("results", {
  id: text("id").primaryKey(),
  examId: text("exam_id").notNull().references(() => exams.id, { onDelete: "restrict" }),
  studentId: text("student_id").notNull().references(() => students.id, { onDelete: "restrict" }),
  attemptId: text("attempt_id").notNull().references(() => examAttempts.id, { onDelete: "cascade" }),
  score: integer("score").notNull(),
  total: integer("total").notNull(),
  percentage: real("percentage").notNull(),
  rank: integer("rank").notNull(),
  percentile: real("percentile").notNull(),
  label: text("label").notNull(),
  publishedAt: text("published_at"),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
}, (table) => [
  uniqueIndex("results_attempt_id_unique").on(table.attemptId),
  uniqueIndex("results_exam_student_unique").on(table.examId, table.studentId),
  index("results_exam_id_idx").on(table.examId),
  index("results_student_id_idx").on(table.studentId),
  index("results_published_at_idx").on(table.publishedAt),
  index("results_exam_score_idx").on(table.examId, table.score),
  ],
);

export const attendance = sqliteTable("attendance", {
  id: text("id").primaryKey(),
  studentId: text("student_id").notNull()
    .references(() => students.id, { onDelete: "restrict" }),
  batchId: text("batch_id")
    .references(() => batches.id, { onDelete: "restrict" }),
  sessionType: text("session_type", { enum: ["academy", "ground"] }).notNull().default("academy"),
  date: text("date").notNull(),
  status: text("status", { enum: ["Present", "Absent", "Late", "Leave"] }).notNull(),
  markedBy: text("marked_by").notNull()
    .references(() => users.id, { onDelete: "restrict" }),
  markedAt: text("marked_at").notNull(),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
}, (table) => [
  check("attendance_session_type_check", sql`${table.sessionType} IN ('academy', 'ground')`),
  check("attendance_status_check", sql`${table.status} IN ('Present', 'Absent', 'Late', 'Leave')`),
  uniqueIndex("attendance_student_date_session_unique").on(table.studentId, table.date, table.sessionType),
  index("attendance_batch_date_idx").on(table.batchId, table.date),
  index("attendance_student_date_idx").on(table.studentId, table.date),
  index("attendance_date_id_idx").on(table.date, table.id),
  index("attendance_session_date_idx").on(table.sessionType, table.date),
]);

export const notices = sqliteTable("notices", {
  id: text("id").primaryKey(),
  title: text("title").notNull(),
  description: text("description").notNull(),
  audienceType: text("audience_type", { enum: ["all", "batch"] }).notNull(),
  batchId: text("batch_id").references(() => batches.id, { onDelete: "set null" }),
  status: text("status", { enum: ["Published", "Draft"] }).notNull().default("Draft"),
  publishedOn: text("published_on"),
  createdBy: text("created_by").notNull().references(() => users.id, { onDelete: "restrict" }),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
}, (table) => [
  check("notices_audience_type_check", sql`${table.audienceType} IN ('all', 'batch')`),
  check("notices_status_check", sql`${table.status} IN ('Published', 'Draft')`),
  check(
    "notices_audience_batch_check",
    sql`(${table.audienceType} = 'all' AND ${table.batchId} IS NULL) OR (${table.audienceType} = 'batch' AND ${table.batchId} IS NOT NULL)`,
  ),
  index("notices_batch_id_idx").on(table.batchId),
  index("notices_audience_type_idx").on(table.audienceType),
  index("notices_status_idx").on(table.status),
  index("notices_published_on_idx").on(table.publishedOn),
  index("notices_created_by_idx").on(table.createdBy),
]);

export const facilities = sqliteTable("facilities", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  type: text("type").notNull(),
  scheduleText: text("schedule_text").notNull(),
  capacity: text("capacity").notNull(),
  status: text("status", { enum: ["Available", "In use"] }).notNull().default("Available"),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
}, (table) => [
  check("facilities_status_check", sql`${table.status} IN ('Available', 'In use')`),
  index("facilities_name_idx").on(table.name),
  index("facilities_type_idx").on(table.type),
  index("facilities_status_idx").on(table.status),
]);

export const timetableEntries = sqliteTable("timetable_entries", {
  id: text("id").primaryKey(),
  title: text("title").notNull(),
  activityType: text("activity_type").notNull(),
  batchId: text("batch_id").notNull().references(() => batches.id, { onDelete: "restrict" }),
  trainerId: text("trainer_id").references(() => trainers.id, { onDelete: "set null" }),
  dayOfWeek: text("day_of_week", {
    enum: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"],
  }).notNull(),
  startTime: text("start_time").notNull(),
  endTime: text("end_time").notNull(),
  location: text("location").notNull(),
  status: text("status", { enum: ["Scheduled", "Cancelled"] }).notNull().default("Scheduled"),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
}, (table) => [
  check(
    "timetable_entries_day_of_week_check",
    sql`${table.dayOfWeek} IN ('Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday')`,
  ),
  check("timetable_entries_status_check", sql`${table.status} IN ('Scheduled', 'Cancelled')`),
  check(
    "timetable_entries_start_time_check",
    sql`length(${table.startTime}) = 5 AND ${table.startTime} GLOB '[0-2][0-9]:[0-5][0-9]' AND CAST(substr(${table.startTime}, 1, 2) AS INTEGER) < 24`,
  ),
  check(
    "timetable_entries_end_time_check",
    sql`length(${table.endTime}) = 5 AND ${table.endTime} GLOB '[0-2][0-9]:[0-5][0-9]' AND CAST(substr(${table.endTime}, 1, 2) AS INTEGER) < 24`,
  ),
  check("timetable_entries_time_order_check", sql`${table.startTime} < ${table.endTime}`),
  index("timetable_entries_batch_id_idx").on(table.batchId),
  index("timetable_entries_trainer_id_idx").on(table.trainerId),
  index("timetable_entries_day_of_week_idx").on(table.dayOfWeek),
  index("timetable_entries_status_idx").on(table.status),
]);

export const groundLogs = sqliteTable("ground_logs", {
  id: text("id").primaryKey(),
  studentId: text("student_id").notNull().references(() => students.id, { onDelete: "restrict" }),
  batchId: text("batch_id").notNull().references(() => batches.id, { onDelete: "restrict" }),
  date: text("date").notNull(),
  runs: text("runs").notNull(),
  shotPut: text("shot_put").notNull(),
  other: text("other").notNull(),
  notes: text("notes"),
  createdBy: text("created_by").notNull().references(() => users.id, { onDelete: "restrict" }),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
}, (table) => [
  uniqueIndex("ground_logs_student_date_unique").on(table.studentId, table.date),
  index("ground_logs_batch_date_idx").on(table.batchId, table.date),
  index("ground_logs_student_date_idx").on(table.studentId, table.date),
]);

export const groundTargets = sqliteTable("ground_targets", {
  id: integer("id").primaryKey(),
  run100mMaxS: real("run100m_max_s"),
  run1600mMaxS: real("run1600m_max_s"),
  shotPutMinM: real("shot_put_min_m"),
  updatedBy: text("updated_by").references(() => users.id, { onDelete: "restrict" }),
  updatedAt: text("updated_at"),
}, (table) => [
  check("ground_targets_id_check", sql`${table.id} = 1`),
  check("ground_targets_run100m_check", sql`${table.run100mMaxS} IS NULL OR ${table.run100mMaxS} > 0`),
  check("ground_targets_run1600m_check", sql`${table.run1600mMaxS} IS NULL OR ${table.run1600mMaxS} > 0`),
  check("ground_targets_shot_put_check", sql`${table.shotPutMinM} IS NULL OR ${table.shotPutMinM} > 0`),
]);
