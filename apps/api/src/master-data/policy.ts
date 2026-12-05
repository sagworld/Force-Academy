import type { AuthenticatedUser } from "../bindings.js";

export type MasterDataResource =
  | "courses"
  | "trainers"
  | "batches"
  | "students"
  | "notices"
  | "facilities"
  | "timetable";

export interface ScopePredicate {
  sql: string;
  bindings: Array<string | null>;
}

const noRows: ScopePredicate = { sql: "0 = 1", bindings: [] };
const unrestricted: ScopePredicate = { sql: "1 = 1", bindings: [] };

export function scopeForResource(
  resource: MasterDataResource,
  user: AuthenticatedUser,
): ScopePredicate {
  if (user.role === "admin") return unrestricted;

  if (resource === "courses" || resource === "facilities") {
    return unrestricted;
  }

  if (resource === "trainers") {
    if (user.role === "teacher") {
      return user.trainerId
        ? { sql: "t.id = ?", bindings: [user.trainerId] }
        : noRows;
    }
    if (!user.studentId) return noRows;
    return {
      sql: `t.id = (
        SELECT b.trainer_id
        FROM students AS s
        INNER JOIN batches AS b ON b.id = s.batch_id
        WHERE s.id = ? AND s.archived_at IS NULL AND b.archived_at IS NULL
        LIMIT 1
      )`,
      bindings: [user.studentId],
    };
  }

  if (resource === "batches") {
    if (user.role === "teacher") {
      return user.trainerId
        ? { sql: "b.trainer_id = ?", bindings: [user.trainerId] }
        : noRows;
    }
    if (!user.studentId) return noRows;
    return {
      sql: `b.id = (
        SELECT batch_id FROM students
        WHERE id = ? AND archived_at IS NULL
        LIMIT 1
      )`,
      bindings: [user.studentId],
    };
  }

  if (resource === "students") {
    if (user.role === "teacher") {
      return user.trainerId
        ? {
          sql: `s.batch_id IN (
            SELECT id FROM batches WHERE trainer_id = ? AND archived_at IS NULL
          )`,
          bindings: [user.trainerId],
        }
        : noRows;
    }
    return user.studentId
      ? { sql: "s.id = ?", bindings: [user.studentId] }
      : noRows;
  }

  if (resource === "notices") {
    if (user.role === "teacher") {
      return user.trainerId
        ? {
          sql: `n.status = 'Published' AND (
            n.audience_type = 'all' OR n.batch_id IN (
              SELECT id FROM batches WHERE trainer_id = ? AND archived_at IS NULL
            )
          )`,
          bindings: [user.trainerId],
        }
        : { sql: "n.status = 'Published' AND n.audience_type = 'all'", bindings: [] };
    }
    if (!user.studentId) return noRows;
    return {
      sql: `n.status = 'Published' AND (
        n.audience_type = 'all' OR n.batch_id = (
          SELECT s.batch_id FROM students AS s
          INNER JOIN batches AS b ON b.id = s.batch_id
          WHERE s.id = ? AND s.archived_at IS NULL AND b.archived_at IS NULL
          LIMIT 1
        )
      )`,
      bindings: [user.studentId],
    };
  }

  if (resource === "timetable") {
    if (user.role === "teacher") {
      return {
        sql: `((te.trainer_id = ? AND te.batch_id IN (
          SELECT id FROM batches WHERE archived_at IS NULL
        )) OR te.batch_id IN (
          SELECT id FROM batches WHERE trainer_id = ? AND archived_at IS NULL
        ))`,
        bindings: [user.trainerId, user.trainerId],
      };
    }
    if (!user.studentId) return noRows;
    return {
      sql: `te.batch_id = (
        SELECT s.batch_id FROM students AS s
        INNER JOIN batches AS b ON b.id = s.batch_id
        WHERE s.id = ? AND s.archived_at IS NULL AND b.archived_at IS NULL
        LIMIT 1
      )`,
      bindings: [user.studentId],
    };
  }

  return noRows;
}
