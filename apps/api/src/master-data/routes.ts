import { z } from "zod";
import type { Context, Hono } from "hono";
import { prefixedUlid } from "../../../../shared/ids.js";
import type { AppEnvironment, AuthenticatedUser } from "../bindings.js";
import { auditInsertStatement } from "../audit.js";
import { authenticatedUser, requireAuth, requireRole } from "../auth.js";
import { ApiError } from "../errors.js";
import {
  activateFileStatement, assertAttachableFile, markFileDeletingStatement,
} from "../files/service.js";
import { createUserWithTempPassword, resetUserPassword } from "../users.js";
import { scopeForResource, type MasterDataResource, type ScopePredicate } from "./policy.js";

const idValue = z.string().trim().min(1).max(64);
const optionalText = (max: number) => z.string().trim().max(max).nullable().optional();
const nonEmptyText = (max: number) => z.string().trim().min(1).max(max);
const optionalStatus = <T extends [string, ...string[]]>(values: T) =>
  z.string().trim().pipe(z.enum(values)).optional();
const dayOfWeek = z.string().trim().pipe(
  z.enum(["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]),
);
const audienceType = z.string().trim().pipe(z.enum(["all", "batch"]));
const isoDate = z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => {
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
});
const time = z.string().trim().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/);
const trainerBatchIds = z.array(idValue).max(100)
  .refine((ids) => new Set(ids).size === ids.length, "Batch IDs must be unique");

const courseCreate = z.object({
  name: nonEmptyText(120),
  defaultFeePaise: z.number().int().min(0).nullable().optional(),
  status: optionalStatus(["Active", "Inactive"]),
}).strict();
const courseUpdate = courseCreate.partial().refine((value) => Object.keys(value).length > 0);

const trainerCreate = z.object({
  name: nonEmptyText(120),
  email: z.string().trim().max(254).email().nullable().optional(),
  phone: optionalText(40),
  specialization: nonEmptyText(120),
  roleTitle: nonEmptyText(120),
  status: optionalStatus(["On duty", "On leave"]),
  color: nonEmptyText(32),
  loginId: nonEmptyText(64).transform((value) => value.toLowerCase()),
  batchIds: trainerBatchIds.default([]),
}).strict();
const trainerUpdate = z.object({
  name: nonEmptyText(120).optional(),
  email: z.string().trim().max(254).email().nullable().optional(),
  phone: optionalText(40),
  specialization: nonEmptyText(120).optional(),
  roleTitle: nonEmptyText(120).optional(),
  status: optionalStatus(["On duty", "On leave"]),
  color: nonEmptyText(32).optional(),
  batchIds: trainerBatchIds.optional(),
}).strict().refine((value) => Object.keys(value).length > 0);

const batchFields = {
  name: nonEmptyText(120),
  courseId: idValue,
  trainerId: idValue.nullable().optional(),
  scheduleText: nonEmptyText(240),
  startTime: time.nullable().optional(),
  endTime: time.nullable().optional(),
  status: optionalStatus(["In progress", "Completed"]),
  feePaise: z.number().int().min(0).nullable().optional(),
};
const validBatchTimeRange = (value: { startTime?: string | null; endTime?: string | null }) => {
  const hasStartTime = value.startTime !== undefined;
  const hasEndTime = value.endTime !== undefined;
  return hasStartTime === hasEndTime
    && (!hasStartTime || (value.startTime === null && value.endTime === null)
      || (typeof value.startTime === "string" && typeof value.endTime === "string"
        && value.startTime < value.endTime));
};
const batchTimeRangeError = "Start and end times must be provided together, with end time later than start time.";
const batchCreate = z.object(batchFields).strict()
  .refine(validBatchTimeRange, { message: batchTimeRangeError });
const batchUpdate = z.object(batchFields).partial().strict()
  .refine((value) => Object.keys(value).length > 0 && validBatchTimeRange(value), { message: batchTimeRangeError });

const studentCreate = z.object({
  name: nonEmptyText(120),
  email: z.string().trim().max(254).email().nullable().optional(),
  phone: nonEmptyText(40),
  parentPhone: optionalText(40),
  courseId: idValue.nullable().optional(),
  batchId: idValue.nullable().optional(),
  status: optionalStatus(["Active", "Inactive"]),
  joinedOn: isoDate,
  photoFileId: idValue.nullable().optional(),
}).strict();
const studentUpdate = z.object({
  name: nonEmptyText(120).optional(),
  email: z.string().trim().max(254).email().nullable().optional(),
  phone: nonEmptyText(40).optional(),
  parentPhone: optionalText(40),
  courseId: idValue.nullable().optional(),
  batchId: idValue.nullable().optional(),
  status: optionalStatus(["Active", "Inactive"]),
  joinedOn: isoDate.optional(),
  photoFileId: idValue.nullable().optional(),
}).strict().refine((value) => Object.keys(value).length > 0);

const noticeCreate = z.object({
  title: nonEmptyText(160),
  description: nonEmptyText(4000),
  audienceType,
  batchId: idValue.nullable().optional(),
  status: optionalStatus(["Published", "Draft"]),
  publishedOn: isoDate.nullable().optional(),
}).strict();
const noticeUpdate = z.object({
  title: nonEmptyText(160).optional(),
  description: nonEmptyText(4000).optional(),
  audienceType: audienceType.optional(),
  batchId: idValue.nullable().optional(),
  status: optionalStatus(["Published", "Draft"]),
  publishedOn: isoDate.nullable().optional(),
}).strict().refine((value) => Object.keys(value).length > 0);

const facilityCreate = z.object({
  name: nonEmptyText(120),
  type: nonEmptyText(80),
  scheduleText: nonEmptyText(240),
  capacity: nonEmptyText(80),
  status: optionalStatus(["Available", "In use"]),
}).strict();
const facilityUpdate = facilityCreate.partial().refine((value) => Object.keys(value).length > 0);

const timetableCreate = z.object({
  title: nonEmptyText(160),
  activityType: nonEmptyText(80),
  batchId: idValue,
  trainerId: idValue.nullable().optional(),
  dayOfWeek,
  startTime: time,
  endTime: time,
  location: nonEmptyText(160),
  status: optionalStatus(["Scheduled", "Cancelled"]),
}).strict().refine((value) => value.startTime < value.endTime, {
  path: ["endTime"],
  message: "End time must be after start time",
});
const timetableUpdate = z.object({
  title: nonEmptyText(160).optional(),
  activityType: nonEmptyText(80).optional(),
  batchId: idValue.optional(),
  trainerId: idValue.nullable().optional(),
  dayOfWeek: dayOfWeek.optional(),
  startTime: time.optional(),
  endTime: time.optional(),
  location: nonEmptyText(160).optional(),
  status: optionalStatus(["Scheduled", "Cancelled"]),
}).strict().refine((value) => Object.keys(value).length > 0)
  .refine((value) => !value.startTime || !value.endTime || value.startTime < value.endTime, {
    path: ["endTime"],
    message: "End time must be after start time",
  });

const createSchemas = {
  courses: courseCreate,
  trainers: trainerCreate,
  batches: batchCreate,
  students: studentCreate,
  notices: noticeCreate,
  facilities: facilityCreate,
  timetable: timetableCreate,
};
const updateSchemas = {
  courses: courseUpdate,
  trainers: trainerUpdate,
  batches: batchUpdate,
  students: studentUpdate,
  notices: noticeUpdate,
  facilities: facilityUpdate,
  timetable: timetableUpdate,
};

interface ResourceConfig {
  resource: MasterDataResource;
  table: string;
  alias: string;
  from: string;
  select: string;
  fields: Record<string, string>;
  searchColumns: string[];
  sortColumns: Record<string, string>;
  filterColumns: Record<string, string>;
  archiveColumn?: string;
  idPrefix: string;
  singular: string;
  studentTrainerProjection?: boolean;
}

const configs: Record<MasterDataResource, ResourceConfig> = {
  courses: {
    resource: "courses",
    table: "courses",
    alias: "c",
    from: "courses AS c",
    select: `c.id, c.name, c.default_fee_paise AS defaultFeePaise, c.status,
      c.archived_at AS archivedAt, c.created_at AS createdAt, c.updated_at AS updatedAt`,
    fields: { name: "name", defaultFeePaise: "default_fee_paise", status: "status" },
    searchColumns: ["c.name"],
    sortColumns: { name: "c.name", status: "c.status", createdAt: "c.created_at" },
    filterColumns: { status: "c.status" },
    archiveColumn: "c.archived_at",
    idPrefix: "crs",
    singular: "course",
  },
  trainers: {
    resource: "trainers",
    table: "trainers",
    alias: "t",
    from: "trainers AS t",
    select: `t.id, t.name, t.email, t.phone, t.specialization, t.role_title AS roleTitle,
      t.status, t.color, t.archived_at AS archivedAt, t.created_at AS createdAt,
      t.updated_at AS updatedAt`,
    fields: {
      name: "name",
      email: "email",
      phone: "phone",
      specialization: "specialization",
      roleTitle: "role_title",
      status: "status",
      color: "color",
    },
    searchColumns: ["t.name", "t.email", "t.phone", "t.specialization", "t.role_title"],
    sortColumns: { name: "t.name", status: "t.status", specialization: "t.specialization", createdAt: "t.created_at" },
    filterColumns: { status: "t.status" },
    archiveColumn: "t.archived_at",
    idPrefix: "trn",
    singular: "trainer",
    studentTrainerProjection: true,
  },
  batches: {
    resource: "batches",
    table: "batches",
    alias: "b",
    from: "batches AS b INNER JOIN courses AS c ON c.id = b.course_id LEFT JOIN trainers AS t ON t.id = b.trainer_id",
    select: `b.id, b.name, b.course_id AS courseId, c.name AS courseName,
      b.trainer_id AS trainerId, t.name AS trainerName, b.schedule_text AS scheduleText,
      b.start_time AS startTime, b.end_time AS endTime,
      b.status, b.fee_paise AS feePaise, b.archived_at AS archivedAt,
      b.created_at AS createdAt, b.updated_at AS updatedAt`,
    fields: {
      name: "name",
      courseId: "course_id",
      trainerId: "trainer_id",
      scheduleText: "schedule_text",
      startTime: "start_time",
      endTime: "end_time",
      status: "status",
      feePaise: "fee_paise",
    },
    searchColumns: ["b.name", "c.name", "t.name", "b.schedule_text"],
    sortColumns: { name: "b.name", status: "b.status", courseName: "c.name", createdAt: "b.created_at" },
    filterColumns: { status: "b.status", courseId: "b.course_id", trainerId: "b.trainer_id" },
    archiveColumn: "b.archived_at",
    idPrefix: "bat",
    singular: "batch",
  },
  students: {
    resource: "students",
    table: "students",
    alias: "s",
    from: "students AS s LEFT JOIN courses AS c ON c.id = s.course_id LEFT JOIN batches AS b ON b.id = s.batch_id",
    select: `s.id, s.prn, s.name, s.email, s.phone, s.parent_phone AS parentPhone,
      s.course_id AS courseId, c.name AS courseName, s.batch_id AS batchId,
      b.name AS batchName, s.status, s.joined_on AS joinedOn, s.photo_file_id AS photoFileId,
      s.archived_at AS archivedAt, s.created_at AS createdAt, s.updated_at AS updatedAt`,
    fields: {
      name: "name",
      email: "email",
      phone: "phone",
      parentPhone: "parent_phone",
      courseId: "course_id",
      batchId: "batch_id",
      status: "status",
      joinedOn: "joined_on",
      photoFileId: "photo_file_id",
    },
    searchColumns: ["s.prn", "s.name", "s.email", "s.phone", "s.parent_phone", "c.name", "b.name"],
    sortColumns: { name: "s.name", prn: "s.prn", status: "s.status", joinedOn: "s.joined_on", createdAt: "s.created_at" },
    filterColumns: { status: "s.status", courseId: "s.course_id", batchId: "s.batch_id" },
    archiveColumn: "s.archived_at",
    idPrefix: "stu",
    singular: "student",
  },
  notices: {
    resource: "notices",
    table: "notices",
    alias: "n",
    from: "notices AS n LEFT JOIN batches AS b ON b.id = n.batch_id",
    select: `n.id, n.title, n.description, n.audience_type AS audienceType,
      n.batch_id AS batchId, b.name AS batchName, n.status,
      n.published_on AS publishedOn, n.created_by AS createdBy,
      n.created_at AS createdAt, n.updated_at AS updatedAt`,
    fields: {
      title: "title",
      description: "description",
      audienceType: "audience_type",
      batchId: "batch_id",
      status: "status",
      publishedOn: "published_on",
    },
    searchColumns: ["n.title", "n.description", "b.name"],
    sortColumns: { title: "n.title", status: "n.status", publishedOn: "n.published_on", createdAt: "n.created_at" },
    filterColumns: { status: "n.status", audienceType: "n.audience_type", batchId: "n.batch_id" },
    idPrefix: "ntc",
    singular: "notice",
  },
  facilities: {
    resource: "facilities",
    table: "facilities",
    alias: "f",
    from: "facilities AS f",
    select: `f.id, f.name, f.type, f.schedule_text AS scheduleText, f.capacity,
      f.status, f.created_at AS createdAt, f.updated_at AS updatedAt`,
    fields: { name: "name", type: "type", scheduleText: "schedule_text", capacity: "capacity", status: "status" },
    searchColumns: ["f.name", "f.type", "f.schedule_text", "f.capacity"],
    sortColumns: { name: "f.name", type: "f.type", status: "f.status", createdAt: "f.created_at" },
    filterColumns: { status: "f.status", type: "f.type" },
    idPrefix: "fac",
    singular: "facility",
  },
  timetable: {
    resource: "timetable",
    table: "timetable_entries",
    alias: "te",
    from: "timetable_entries AS te INNER JOIN batches AS b ON b.id = te.batch_id LEFT JOIN trainers AS t ON t.id = te.trainer_id",
    select: `te.id, te.title, te.activity_type AS activityType, te.batch_id AS batchId,
      b.name AS batchName, te.trainer_id AS trainerId, t.name AS trainerName,
      te.day_of_week AS dayOfWeek, te.start_time AS startTime, te.end_time AS endTime,
      te.location, te.status, te.created_at AS createdAt, te.updated_at AS updatedAt`,
    fields: {
      title: "title",
      activityType: "activity_type",
      batchId: "batch_id",
      trainerId: "trainer_id",
      dayOfWeek: "day_of_week",
      startTime: "start_time",
      endTime: "end_time",
      location: "location",
      status: "status",
    },
    searchColumns: ["te.title", "te.activity_type", "b.name", "t.name", "te.location"],
    sortColumns: {
      title: "te.title",
      dayOfWeek: "te.day_of_week",
      startTime: "te.start_time",
      status: "te.status",
      createdAt: "te.created_at",
    },
    filterColumns: {
      status: "te.status",
      batchId: "te.batch_id",
      trainerId: "te.trainer_id",
      dayOfWeek: "te.day_of_week",
    },
    idPrefix: "tme",
    singular: "timetable entry",
  },
};

const querySchema = z.object({
  page: z.coerce.number().int().min(1).max(1_000_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().max(120).optional(),
  sort: z.string().trim().max(64).optional(),
  includeArchived: z.enum(["true", "false"]).optional(),
  status: z.string().trim().min(1).max(40).optional(),
  courseId: idValue.optional(),
  trainerId: idValue.optional(),
  batchId: idValue.optional(),
  audienceType: audienceType.optional(),
  dayOfWeek: dayOfWeek.optional(),
  type: z.string().trim().min(1).max(80).optional(),
}).strict();

async function parseBody(
  context: Context<AppEnvironment>,
  schema: z.ZodType,
): Promise<Record<string, unknown>> {
  let value: unknown;
  try {
    value = await context.req.json();
  } catch (error) {
    if (error instanceof SyntaxError || error instanceof TypeError) {
      throw new ApiError("VALIDATION_ERROR", "Request body must be valid JSON");
    }
    throw error;
  }
  return schema.parse(value) as Record<string, unknown>;
}

function requestIp(context: Context<AppEnvironment>): string | null {
  return context.req.header("cf-connecting-ip") ?? null;
}

function rejectUnknownQuery(context: Context<AppEnvironment>, allowed: string[] = []): void {
  const unexpected = Object.keys(context.req.query()).filter((key) => !allowed.includes(key));
  if (unexpected.length > 0) {
    throw new ApiError("VALIDATION_ERROR", "Unexpected query parameter");
  }
}

function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, "\\$&");
}

function throwWriteError(error: unknown): never {
  if (error instanceof Error) {
    if (/UNIQUE constraint failed/i.test(error.message)) {
      throw new ApiError("CONFLICT", "A resource with these unique values already exists");
    }
    if (/FOREIGN KEY constraint failed|CHECK constraint failed|NOT NULL constraint failed/i.test(error.message)) {
      throw new ApiError("VALIDATION_ERROR", "One or more resource values are invalid");
    }
  }
  throw error;
}

function buildWhere(
  config: ResourceConfig,
  scope: ScopePredicate,
  query: z.output<typeof querySchema>,
  includeArchived: boolean,
): { sql: string; bindings: Array<string | number | null> } {
  const predicates = [scope.sql];
  const bindings: Array<string | number | null> = [...scope.bindings];

  if (config.archiveColumn && !includeArchived) predicates.push(`${config.archiveColumn} IS NULL`);
  for (const [key, column] of Object.entries(config.filterColumns)) {
    const value = query[key as keyof typeof query];
    if (typeof value !== "string" || value.length === 0) continue;
    predicates.push(`${column} = ?`);
    bindings.push(value);
  }
  if (query.search) {
    predicates.push(`(${config.searchColumns.map((column) => `${column} LIKE ? ESCAPE '\\'`).join(" OR ")})`);
    const search = `%${escapeLike(query.search)}%`;
    for (let index = 0; index < config.searchColumns.length; index += 1) bindings.push(search);
  }
  return { sql: predicates.join(" AND "), bindings };
}

function buildSort(config: ResourceConfig, value: string | undefined): string {
  if (!value) return `${config.sortColumns.createdAt ?? `${config.alias}.id`} DESC`;
  const match = /^([a-zA-Z]+):(asc|desc)$/i.exec(value);
  if (!match) throw new ApiError("VALIDATION_ERROR", "Sort must use field:asc or field:desc");
  const column = config.sortColumns[match[1]!];
  if (!column) throw new ApiError("VALIDATION_ERROR", "Sort field is not allowed");
  return `${column} ${match[2]!.toUpperCase()}`;
}

function projection(config: ResourceConfig, user: AuthenticatedUser): string {
  if (user.role === "student" && config.studentTrainerProjection) {
    return "t.name, t.specialization";
  }
  return config.select;
}

async function getRecord(
  database: D1Database,
  config: ResourceConfig,
  id: string,
  user: AuthenticatedUser,
  includeArchived = false,
): Promise<Record<string, unknown> | null> {
  const scope = scopeForResource(config.resource, user);
  const predicates = [`${config.alias}.id = ?`, scope.sql];
  const bindings: Array<string | null> = [id, ...scope.bindings];
  if (config.archiveColumn && !includeArchived) predicates.push(`${config.archiveColumn} IS NULL`);
  return database
    .prepare(`SELECT ${projection(config, user)} FROM ${config.from} WHERE ${predicates.join(" AND ")} LIMIT 1`)
    .bind(...bindings)
    .first<Record<string, unknown>>();
}

async function validateRelations(
  database: D1Database,
  resource: MasterDataResource,
  values: Record<string, unknown>,
): Promise<void> {
  const checkActive = async (table: string, id: unknown, label: string) => {
    if (typeof id !== "string") return;
    const row = await database
      .prepare(`SELECT id FROM ${table} WHERE id = ? AND archived_at IS NULL LIMIT 1`)
      .bind(id)
      .first<{ id: string }>();
    if (!row) throw new ApiError("NOT_FOUND", `${label} was not found`);
  };

  if (resource === "batches") {
    await checkActive("courses", values.courseId, "Course");
    await checkActive("trainers", values.trainerId, "Trainer");
  } else if (resource === "students") {
    await checkActive("courses", values.courseId, "Course");
    await checkActive("batches", values.batchId, "Batch");
    if (typeof values.batchId === "string" && typeof values.courseId === "string") {
      const batch = await database.prepare("SELECT course_id FROM batches WHERE id = ?")
        .bind(values.batchId).first<{ course_id: string }>();
      if (batch && batch.course_id !== values.courseId) {
        throw new ApiError("VALIDATION_ERROR", "The selected course does not match the batch");
      }
    }
  } else if (resource === "notices" && values.audienceType === "batch") {
    await checkActive("batches", values.batchId, "Batch");
  } else if (resource === "timetable") {
    await checkActive("batches", values.batchId, "Batch");
    await checkActive("trainers", values.trainerId, "Trainer");
  }
  if (resource === "notices") {
    const batchRequired = values.audienceType === "batch";
    if (batchRequired !== (typeof values.batchId === "string")) {
      throw new ApiError("VALIDATION_ERROR", "Batch notices require a batchId; all-audience notices must omit it");
    }
  }
}

function getTrainerBatchIds(values: Record<string, unknown>): string[] {
  const batchIds = values.batchIds ?? [];
  if (!Array.isArray(batchIds) || !batchIds.every((id): id is string => typeof id === "string")) {
    throw new Error("Validated trainer batch assignments are invalid");
  }
  return batchIds;
}

async function validateTrainerBatchAssignments(
  database: D1Database,
  batchIds: string[],
  trainerId: string | null,
): Promise<void> {
  if (batchIds.length === 0) return;
  const placeholders = batchIds.map(() => "?").join(", ");
  const result = await database.prepare(
    `SELECT id, trainer_id AS trainerId FROM batches
     WHERE id IN (${placeholders}) AND archived_at IS NULL`,
  ).bind(...batchIds).all<{ id: string; trainerId: string | null }>();
  const rows = result.results ?? [];
  if (rows.length !== batchIds.length) {
    throw new ApiError("NOT_FOUND", "One or more selected batches were not found");
  }
  if (rows.some((batch) => batch.trainerId !== null && batch.trainerId !== trainerId)) {
    throw new ApiError("CONFLICT", "One or more selected batches are already assigned to another trainer");
  }
}

function trainerBatchAssignmentStatements(
  database: D1Database,
  trainerId: string,
  batchIds: string[],
  at: string,
): D1PreparedStatement[] {
  const statements: D1PreparedStatement[] = [];
  const excludedBatches = batchIds.length
    ? ` AND id NOT IN (${batchIds.map(() => "?").join(", ")})`
    : "";
  statements.push(database.prepare(
    `UPDATE batches SET trainer_id = NULL, updated_at = ?
     WHERE trainer_id = ?${excludedBatches}`,
  ).bind(at, trainerId, ...batchIds));
  if (batchIds.length > 0) {
    statements.push(database.prepare(
      `UPDATE batches SET trainer_id = ?, updated_at = ?
       WHERE id IN (${batchIds.map(() => "?").join(", ")}) AND archived_at IS NULL`,
    ).bind(trainerId, at, ...batchIds));
  }
  return statements;
}

function mergeValues(
  current: Record<string, unknown>,
  changes: Record<string, unknown>,
): Record<string, unknown> {
  return { ...current, ...changes };
}

async function ensureNoTimetableOverlap(
  database: D1Database,
  values: Record<string, unknown>,
  exceptId: string | null,
  force: boolean,
): Promise<void> {
  if (values.status !== "Scheduled" || force) return;
  const row = await database.prepare(
    `SELECT id FROM timetable_entries
     WHERE status = 'Scheduled'
       AND day_of_week = ?
       AND (? IS NULL OR id != ?)
       AND (batch_id = ? OR (? IS NOT NULL AND trainer_id = ?))
       AND start_time < ? AND end_time > ?
     LIMIT 1`,
  ).bind(
    values.dayOfWeek,
    exceptId,
    exceptId,
    values.batchId,
    values.trainerId ?? null,
    values.trainerId ?? null,
    values.endTime,
    values.startTime,
  ).first<{ id: string }>();
  if (row) throw new ApiError("CONFLICT", "Timetable entry overlaps an existing scheduled entry");
}

function fieldEntries(
  config: ResourceConfig,
  values: Record<string, unknown>,
): Array<[string, unknown]> {
  return Object.entries(config.fields)
    .filter(([key]) => Object.prototype.hasOwnProperty.call(values, key))
    .map(([key, column]) => [column, values[key]]);
}

function insertStatement(
  database: D1Database,
  config: ResourceConfig,
  id: string,
  values: Record<string, unknown>,
  createdBy: string,
): D1PreparedStatement {
  const at = new Date().toISOString();
  const entries = fieldEntries(config, values).filter(([, value]) => value !== undefined);
  const columns = ["id", ...entries.map(([column]) => column)];
  const params: unknown[] = [id, ...entries.map(([, value]) => value)];
  if (config.resource === "notices") {
    columns.push("created_by");
    params.push(createdBy);
  }
  columns.push("created_at", "updated_at");
  params.push(at, at);
  return database.prepare(
    `INSERT INTO ${config.table} (${columns.join(", ")})
     VALUES (${columns.map(() => "?").join(", ")})`,
  ).bind(...params);
}

async function createResource(
  context: Context<AppEnvironment>,
  resource: MasterDataResource,
): Promise<Response> {
  const config = configs[resource];
  rejectUnknownQuery(context, resource === "timetable" ? ["force"] : []);
  const values = await parseBody(context, createSchemas[resource]);
  const user = authenticatedUser(context);
  await validateRelations(context.env.DB, resource, values);
  if (resource === "notices" && user.role === "teacher") {
    const notice = values as z.output<typeof noticeCreate>;
    if (notice.audienceType !== "batch" || !notice.batchId || notice.status === "Draft") {
      throw new ApiError("FORBIDDEN", "Teachers may publish notices only to their assigned batches");
    }
    if (!user.trainerId) {
      throw new ApiError("FORBIDDEN", "A trainer profile is required to create batch notices");
    }
    const assignedBatch = await context.env.DB.prepare(
      `SELECT id FROM batches
       WHERE id = ? AND trainer_id = ? AND archived_at IS NULL
       LIMIT 1`,
    ).bind(notice.batchId, user.trainerId).first<{ id: string }>();
    if (!assignedBatch) {
      throw new ApiError("FORBIDDEN", "Teachers may create notices only for their assigned batches");
    }
    notice.status = "Published";
  }
  const studentPhoto = resource === "students"
    ? await assertAttachableFile(
      context.env.DB,
      (values.photoFileId as string | null | undefined) ?? null,
      "student_photo",
      user,
    )
    : null;
  const id = prefixedUlid(config.idPrefix);
  if (resource === "trainers") {
    await validateTrainerBatchAssignments(context.env.DB, getTrainerBatchIds(values), null);
  }
  const actor = user.id;
  const pepper = context.env.PEPPER;

  try {
    if (resource === "timetable") {
      const forceValue = context.req.query("force");
      if (forceValue !== undefined && forceValue !== "true" && forceValue !== "false") {
        throw new ApiError("VALIDATION_ERROR", "force must be true or false");
      }
      await ensureNoTimetableOverlap(
        context.env.DB,
        { ...values, status: values.status ?? "Scheduled", trainerId: values.trainerId ?? null },
        id,
        forceValue === "true",
      );
    }

    if (resource === "students") {
      if (!pepper) throw new Error("PEPPER is required for password operations");
      const counter = await context.env.DB.prepare(
        `INSERT INTO counters (key, value) VALUES ('prn', 1)
         ON CONFLICT(key) DO UPDATE SET value = value + 1
         RETURNING value`,
      ).first<{ value: number }>();
      if (!counter) throw new Error("PRN counter did not return a value");
      const prn = `SCA${String(counter.value).padStart(4, "0")}`;
      const now = new Date().toISOString();
      const studentValues = { ...values, prn };
      const insert = insertStudentStatement(context.env.DB, config, id, studentValues, now);
      const beforeUserInsert: D1PreparedStatement[] = [insert];
      if (studentPhoto) beforeUserInsert.push(activateFileStatement(context.env.DB, studentPhoto, now));
      const result = await createUserWithTempPassword(
        context.env.DB,
        { role: "student", loginId: prn, name: String(values.name), studentId: id },
        pepper,
        {
          beforeUserInsert,
          afterUserInsert: [auditInsertStatement(context.env.DB, {
            actorUserId: actor, action: "created", entity: config.singular,
            entityId: id, ip: requestIp(context), at: now,
          })],
        },
      );
      const record = await getRecord(context.env.DB, config, id, user, true);
      if (!record) throw new Error("Created student could not be loaded");
      return context.json({ data: { ...record, credentials: { loginId: prn, temporaryPassword: result.temporaryPassword } } }, 201);
    }

    if (resource === "trainers") {
      if (!pepper) throw new Error("PEPPER is required for password operations");
      const now = new Date().toISOString();
      const trainerValues = { ...values };
      const batchIds = getTrainerBatchIds(trainerValues);
      const loginId = String(trainerValues.loginId);
      delete trainerValues.loginId;
      const insert = insertStatement(context.env.DB, config, id, trainerValues, actor);
      const batchAssignments = trainerBatchAssignmentStatements(context.env.DB, id, batchIds, now);
      const result = await createUserWithTempPassword(
        context.env.DB,
        { role: "teacher", loginId, name: String(values.name), trainerId: id },
        pepper,
        {
          beforeUserInsert: [insert, ...batchAssignments],
          afterUserInsert: [auditInsertStatement(context.env.DB, {
            actorUserId: actor, action: "created", entity: config.singular,
            entityId: id, ip: requestIp(context), at: now,
          })],
        },
      );
      const record = await getRecord(context.env.DB, config, id, user, true);
      if (!record) throw new Error("Created trainer could not be loaded");
      return context.json({
        data: {
          ...record,
          credentials: { loginId: loginId.trim().toLowerCase(), temporaryPassword: result.temporaryPassword },
        },
      }, 201);
    }

    const at = new Date().toISOString();
    await context.env.DB.batch([
      insertStatement(context.env.DB, config, id, values, actor),
      auditInsertStatement(context.env.DB, {
        actorUserId: actor, action: "created", entity: config.singular,
        entityId: id, ip: requestIp(context), at,
      }),
    ]);
  } catch (error) {
    throwWriteError(error);
  }

  const record = await getRecord(context.env.DB, config, id, user, true);
  if (!record) throw new Error("Created resource could not be loaded");
  return context.json({ data: record }, 201);
}

function insertStudentStatement(
  database: D1Database,
  config: ResourceConfig,
  id: string,
  values: Record<string, unknown>,
  at: string,
): D1PreparedStatement {
  const entries = fieldEntries(config, values).filter(([, value]) => value !== undefined);
  const columns = ["id", "prn", ...entries.map(([column]) => column), "created_at", "updated_at"];
  const params: unknown[] = [id, values.prn, ...entries.map(([, value]) => value), at, at];
  return database.prepare(
    `INSERT INTO ${config.table} (${columns.join(", ")})
     VALUES (${columns.map(() => "?").join(", ")})`,
  ).bind(...params);
}

async function updateResource(
  context: Context<AppEnvironment>,
  resource: MasterDataResource,
): Promise<Response> {
  const config = configs[resource];
  rejectUnknownQuery(context, resource === "timetable" ? ["force"] : []);
  const id = idValue.parse(context.req.param("id"));
  const user = authenticatedUser(context);
  const current = await getRecord(context.env.DB, config, id, user);
  if (!current) throw new ApiError("NOT_FOUND", `${config.singular} not found`);
  const changes = await parseBody(context, updateSchemas[resource]);
  const merged = mergeValues(current, changes);
  await validateRelations(context.env.DB, resource, merged);
  const trainerBatchIdsChanged = resource === "trainers"
    && Object.prototype.hasOwnProperty.call(changes, "batchIds");
  if (trainerBatchIdsChanged) {
    await validateTrainerBatchAssignments(context.env.DB, getTrainerBatchIds(changes), id);
  }
  const photoChanged = resource === "students"
    && Object.prototype.hasOwnProperty.call(changes, "photoFileId");
  const studentPhoto = photoChanged
    && changes.photoFileId !== current.photoFileId
    ? await assertAttachableFile(
      context.env.DB,
      (changes.photoFileId as string | null | undefined) ?? null,
      "student_photo",
      user,
    )
    : null;

  if (resource === "timetable") {
    const forceValue = context.req.query("force");
    if (forceValue !== undefined && forceValue !== "true" && forceValue !== "false") {
      throw new ApiError("VALIDATION_ERROR", "force must be true or false");
    }
    await ensureNoTimetableOverlap(
      context.env.DB,
      merged,
      id,
      forceValue === "true" && user.role === "admin",
    );
  }

  const entries = fieldEntries(config, changes).filter(([, value]) => value !== undefined);
  const at = new Date().toISOString();
  const assignments = entries.map(([column]) => `${column} = ?`);
  assignments.push("updated_at = ?");
  const bindings = [...entries.map(([, value]) => value), at, id];

  try {
    const statements: D1PreparedStatement[] = [
      context.env.DB.prepare(`UPDATE ${config.table} SET ${assignments.join(", ")} WHERE id = ?`)
        .bind(...bindings),
    ];
    if (trainerBatchIdsChanged) {
      statements.push(...trainerBatchAssignmentStatements(
        context.env.DB,
        id,
        getTrainerBatchIds(changes),
        at,
      ));
    }
    if (studentPhoto && changes.photoFileId !== current.photoFileId) {
      statements.push(activateFileStatement(context.env.DB, studentPhoto, at));
    }
    if (photoChanged && typeof current.photoFileId === "string"
      && current.photoFileId !== changes.photoFileId) {
      statements.push(markFileDeletingStatement(context.env.DB, current.photoFileId, at));
    }
    if ((resource === "students" || resource === "trainers") && typeof changes.name === "string") {
      const userColumn = resource === "students" ? "student_id" : "trainer_id";
      statements.push(
        context.env.DB.prepare(`UPDATE users SET name = ?, updated_at = ? WHERE ${userColumn} = ?`)
          .bind(changes.name, at, id),
      );
    }
    statements.push(auditInsertStatement(context.env.DB, {
      actorUserId: user.id,
      action: "updated",
      entity: config.singular,
      entityId: id,
      details: { changed_fields: Object.keys(changes) },
      ip: requestIp(context),
      at,
    }));
    await context.env.DB.batch(statements);
  } catch (error) {
    throwWriteError(error);
  }

  const record = await getRecord(context.env.DB, config, id, user);
  if (!record) throw new ApiError("NOT_FOUND", `${config.singular} not found`);
  return context.json({ data: record });
}

async function listResources(
  context: Context<AppEnvironment>,
  resource: MasterDataResource,
): Promise<Response> {
  const config = configs[resource];
  const user = authenticatedUser(context);
  const query = querySchema.parse(context.req.query());
  if (query.includeArchived === "true" && user.role !== "admin") {
    throw new ApiError("FORBIDDEN", "Only admins may include archived records");
  }
  for (const key of ["status", "courseId", "trainerId", "batchId", "audienceType", "dayOfWeek", "type"]) {
    if (query[key as keyof typeof query] !== undefined && !Object.prototype.hasOwnProperty.call(config.filterColumns, key)) {
      throw new ApiError("VALIDATION_ERROR", `Filter ${key} is not supported for ${resource}`);
    }
  }

  const where = buildWhere(
    config,
    scopeForResource(resource, user),
    query,
    query.includeArchived === "true" && user.role === "admin",
  );
  const sort = buildSort(config, query.sort);
  const offset = (query.page - 1) * query.pageSize;
  const [count, rows] = await Promise.all([
    context.env.DB.prepare(`SELECT COUNT(*) AS total FROM ${config.from} WHERE ${where.sql}`)
      .bind(...where.bindings)
      .first<{ total: number }>(),
    context.env.DB.prepare(
      `SELECT ${projection(config, user)} FROM ${config.from}
       WHERE ${where.sql} ORDER BY ${sort} LIMIT ? OFFSET ?`,
    )
      .bind(...where.bindings, query.pageSize, offset)
      .all<Record<string, unknown>>(),
  ]);
  if (!count || !rows.results) throw new Error("Resource list query returned incomplete results");
  return context.json({
    data: rows.results,
    meta: { total: count.total, page: query.page, pageSize: query.pageSize },
  });
}

async function readResource(
  context: Context<AppEnvironment>,
  resource: MasterDataResource,
): Promise<Response> {
  const config = configs[resource];
  const user = authenticatedUser(context);
  const query = z.object({ includeArchived: z.enum(["true", "false"]).optional() }).strict()
    .parse(context.req.query());
  const includeArchived = query.includeArchived === "true";
  if (includeArchived && user.role !== "admin") {
    throw new ApiError("FORBIDDEN", "Only admins may include archived records");
  }
  const record = await getRecord(
    context.env.DB,
    config,
    idValue.parse(context.req.param("id")),
    user,
    includeArchived,
  );
  if (!record) throw new ApiError("NOT_FOUND", `${config.singular} not found`);
  if (resource === "students") {
    const admission = await context.env.DB.prepare(
      `SELECT a.code AS admissionCode, a.applied_on AS appliedOn,
         a.course_fee_paise AS courseFeePaise,
         a.father_name AS fatherName, a.mother_name AS motherName,
         a.date_of_birth AS dateOfBirth, a.birth_place AS birthPlace,
         a.birth_mark AS birthMark,
         a.gender, a.marital_status AS maritalStatus, a.spouse_name AS spouseName,
         a.address, a.aadhaar_number AS aadhaarNumber,
         a.caste_category AS casteCategory, a.caste, a.education,
         a.education_stream AS educationStream,
         a.terms_accepted_at AS termsAcceptedAt
       FROM admissions AS a
       WHERE a.student_id = ?
       ORDER BY a.updated_at DESC
       LIMIT 1`,
    ).bind(record.id).first<Record<string, unknown>>();
    if (admission) {
      return context.json({
        data: {
          ...admission,
          ...record,
          aadhaarNumber: user.role === "admin" ? admission.aadhaarNumber ?? null : null,
        },
      });
    }
  }
  return context.json({ data: record });
}

async function archiveOrDelete(
  context: Context<AppEnvironment>,
  resource: MasterDataResource,
): Promise<Response> {
  const config = configs[resource];
  rejectUnknownQuery(context);
  const id = idValue.parse(context.req.param("id"));
  const user = authenticatedUser(context);
  const existing = await context.env.DB.prepare(`SELECT id FROM ${config.table} WHERE id = ?`)
    .bind(id)
    .first<{ id: string }>();
  if (!existing) throw new ApiError("NOT_FOUND", `${config.singular} not found`);
  const at = new Date().toISOString();

  if (config.archiveColumn) {
    if (resource === "batches") {
      const activeStudents = await context.env.DB.prepare(
        "SELECT id FROM students WHERE batch_id = ? AND status = 'Active' AND archived_at IS NULL LIMIT 1",
      ).bind(id).first<{ id: string }>();
      if (activeStudents) throw new ApiError("CONFLICT", "Batch has active students");
    } else if (resource === "trainers") {
      const activeBatch = await context.env.DB.prepare(
        "SELECT id FROM batches WHERE trainer_id = ? AND status = 'In progress' AND archived_at IS NULL LIMIT 1",
      ).bind(id).first<{ id: string }>();
      if (activeBatch) throw new ApiError("CONFLICT", "Trainer is assigned to an active batch");
    } else if (resource === "courses") {
      const usedBatch = await context.env.DB.prepare(
        "SELECT id FROM batches WHERE course_id = ? AND status = 'In progress' AND archived_at IS NULL LIMIT 1",
      ).bind(id).first<{ id: string }>();
      const activeStudent = await context.env.DB.prepare(
        "SELECT id FROM students WHERE course_id = ? AND status = 'Active' AND archived_at IS NULL LIMIT 1",
      ).bind(id).first<{ id: string }>();
      if (usedBatch || activeStudent) throw new ApiError("CONFLICT", "Course is used by active records");
    }

    const statements: D1PreparedStatement[] = [
      context.env.DB.prepare(
        `UPDATE ${config.table} SET archived_at = ?, updated_at = ? WHERE id = ? AND archived_at IS NULL`,
      ).bind(at, at, id),
    ];
    if (resource === "students" || resource === "trainers") {
      const userColumn = resource === "students" ? "student_id" : "trainer_id";
      statements.push(
        context.env.DB.prepare(`UPDATE users SET status = 'disabled', updated_at = ? WHERE ${userColumn} = ?`)
          .bind(at, id),
        context.env.DB.prepare(
          `DELETE FROM sessions WHERE user_id IN (SELECT id FROM users WHERE ${userColumn} = ?)`,
        ).bind(id),
      );
    }
    statements.push(auditInsertStatement(context.env.DB, {
      actorUserId: user.id,
      action: "archived",
      entity: config.singular,
      entityId: id,
      ip: requestIp(context),
      at,
    }));
    const result = await context.env.DB.batch(statements);
    if (result[0]?.meta.changes !== 1) throw new ApiError("CONFLICT", `${config.singular} is already archived`);
  } else {
    const result = await context.env.DB.batch([
      context.env.DB.prepare(`DELETE FROM ${config.table} WHERE id = ?`).bind(id),
      auditInsertStatement(context.env.DB, {
        actorUserId: user.id,
        action: "deleted",
        entity: config.singular,
        entityId: id,
        ip: requestIp(context),
        at,
      }),
    ]);
    if (result[0]?.meta.changes !== 1) throw new ApiError("NOT_FOUND", `${config.singular} not found`);
  }
  return context.body(null, 204);
}

async function restoreResource(
  context: Context<AppEnvironment>,
  resource: MasterDataResource,
): Promise<Response> {
  const config = configs[resource];
  rejectUnknownQuery(context);
  const id = idValue.parse(context.req.param("id"));
  const user = authenticatedUser(context);
  if (!config.archiveColumn) throw new ApiError("NOT_FOUND", "Restore is not supported");
  const at = new Date().toISOString();
  try {
    const statements: D1PreparedStatement[] = [
      context.env.DB.prepare(
        `UPDATE ${config.table} SET archived_at = NULL, updated_at = ?
         WHERE id = ? AND archived_at IS NOT NULL`,
      ).bind(at, id),
    ];
    if (resource === "students" || resource === "trainers") {
      const userColumn = resource === "students" ? "student_id" : "trainer_id";
      statements.push(
        context.env.DB.prepare(`UPDATE users SET status = 'active', updated_at = ? WHERE ${userColumn} = ?`)
          .bind(at, id),
      );
    }
    statements.push(auditInsertStatement(context.env.DB, {
      actorUserId: user.id,
      action: "restored",
      entity: config.singular,
      entityId: id,
      ip: requestIp(context),
      at,
    }));
    const result = await context.env.DB.batch(statements);
    if (result[0]?.meta.changes !== 1) {
      const exists = await context.env.DB.prepare(`SELECT id FROM ${config.table} WHERE id = ?`)
        .bind(id).first<{ id: string }>();
      if (!exists) throw new ApiError("NOT_FOUND", `${config.singular} not found`);
      throw new ApiError("CONFLICT", `${config.singular} is not archived`);
    }
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throwWriteError(error);
  }
  const record = await getRecord(context.env.DB, config, id, user);
  if (!record) throw new Error("Restored resource could not be loaded");
  return context.json({ data: record });
}

async function resetLinkedPassword(
  context: Context<AppEnvironment>,
  resource: "students" | "trainers",
): Promise<Response> {
  const config = configs[resource];
  rejectUnknownQuery(context);
  const id = idValue.parse(context.req.param("id"));
  const linkedUser = await context.env.DB.prepare(
    `SELECT id, login_id AS loginId FROM users WHERE ${resource === "students" ? "student_id" : "trainer_id"} = ? LIMIT 1`,
  ).bind(id).first<{ id: string; loginId: string }>();
  const entity = await context.env.DB.prepare(
    `SELECT id FROM ${config.table} WHERE id = ?`,
  ).bind(id).first<{ id: string }>();
  if (!entity || !linkedUser) throw new ApiError("NOT_FOUND", `${config.singular} login not found`);
  const actor = authenticatedUser(context);
  const sessionId = context.get("sessionId");
  if (!sessionId) throw new Error("Session ID is unavailable after requireAuth");
  const pepper = context.env.PEPPER;
  if (!pepper) throw new Error("PEPPER is required for password operations");
  const temporaryPassword = await resetUserPassword(context.env.DB, {
    userId: linkedUser.id,
    actorUserId: actor.id,
    sessionIdToKeep: sessionId,
    pepper,
    auditEntity: config.singular,
    auditEntityId: id,
    ip: requestIp(context),
  });
  return context.json({ data: { loginId: linkedUser.loginId, temporaryPassword } });
}

export function registerMasterDataRoutes(app: Hono<AppEnvironment>): void {
  for (const resource of Object.keys(configs) as MasterDataResource[]) {
    const path = `/api/v1/${resource}`;
    app.get(path, requireAuth, (context) => listResources(context, resource));
    app.get(`${path}/:id`, requireAuth, (context) => readResource(context, resource));
    app.post(
      path,
      resource === "notices" ? requireRole("admin", "teacher") : requireRole("admin"),
      (context) => createResource(context, resource),
    );
    app.put(`${path}/:id`, requireRole("admin"), (context) => updateResource(context, resource));
    app.delete(`${path}/:id`, requireRole("admin"), (context) => archiveOrDelete(context, resource));
    if (configs[resource].archiveColumn) {
      app.post(`${path}/:id/restore`, requireRole("admin"), (context) => restoreResource(context, resource));
    }
  }
  app.post("/api/v1/students/:id/reset-password", requireRole("admin"), (context) =>
    resetLinkedPassword(context, "students"),
  );
  app.post("/api/v1/trainers/:id/reset-password", requireRole("admin"), (context) =>
    resetLinkedPassword(context, "trainers"),
  );
}
