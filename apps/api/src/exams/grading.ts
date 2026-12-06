import { prefixedUlid } from "../../../../shared/ids.js";
import { auditInsertStatement } from "../audit.js";

interface AttemptRow {
  id: string;
  exam_id: string;
  student_id: string;
  deadline_at: string;
  submitted_at: string | null;
  status: "InProgress" | "Submitted" | "AutoSubmitted";
  score: number | null;
  total: number | null;
}

function rankUpdateStatement(database: D1Database, examId: string) {
  return database.prepare(
    `WITH ranked AS (
       SELECT id,
         RANK() OVER (ORDER BY score DESC) AS computed_rank,
         ROUND(
           100.0 * (SELECT COUNT(*) FROM results AS lower_result
             WHERE lower_result.exam_id = current.exam_id
               AND lower_result.score < current.score)
           / COUNT(*) OVER (), 1
         ) AS computed_percentile
       FROM results AS current
       WHERE exam_id = ?
     )
     UPDATE results
     SET rank = (SELECT computed_rank FROM ranked WHERE ranked.id = results.id),
         percentile = (SELECT computed_percentile FROM ranked WHERE ranked.id = results.id),
         updated_at = ?
     WHERE exam_id = ?`,
  );
}

export async function getAttempt(
  database: D1Database,
  attemptId: string,
): Promise<AttemptRow | null> {
  return database.prepare(
    `SELECT id, exam_id, student_id, deadline_at, submitted_at, status, score, total
     FROM exam_attempts WHERE id = ? LIMIT 1`,
  ).bind(attemptId).first<AttemptRow>();
}

export async function finalizeAttempt(
  database: D1Database,
  attemptId: string,
  now: Date,
  actorUserId: string | null = null,
  violationCount?: number,
): Promise<AttemptRow | null> {
  const attempt = await getAttempt(database, attemptId);
  if (!attempt || attempt.status !== "InProgress") return attempt;

  const at = now.toISOString();
  const status = attempt.deadline_at <= at ? "AutoSubmitted" : "Submitted";
  const violationSql = violationCount === undefined
    ? "violation_count"
    : "?";
  const updateBindings: (string | number)[] = [
    at,
    status,
    ...(violationCount === undefined ? [] : [violationCount]),
    at,
    attemptId,
  ];
  await database.batch([
    database.prepare(
      `UPDATE exam_attempts
       SET submitted_at = ?, status = ?, violation_count = ${violationSql},
           score = (
             SELECT COUNT(*) FROM exam_answers AS a
             INNER JOIN exam_questions AS q ON q.id = a.question_id
             WHERE a.attempt_id = exam_attempts.id
               AND a.selected_index = q.correct_index
           ),
           total = (SELECT COUNT(*) FROM exam_questions WHERE exam_id = exam_attempts.exam_id),
           updated_at = ?
       WHERE id = ? AND status = 'InProgress'`,
    ).bind(...updateBindings),
    database.prepare(
      `INSERT INTO results
       (id, exam_id, student_id, attempt_id, score, total, percentage, rank,
        percentile, label, published_at, created_at, updated_at)
       SELECT ?, a.exam_id, a.student_id, a.id, a.score, a.total,
         CASE WHEN a.total = 0 THEN 0 ELSE ROUND(a.score * 100.0 / a.total, 1) END,
         1, 0,
         CASE
           WHEN (CASE WHEN a.total = 0 THEN 0 ELSE a.score * 100.0 / a.total END)
             >= COALESCE(json_extract(p.settings, '$.resultThresholds.excellent'), 85)
             THEN 'Excellent'
           WHEN (CASE WHEN a.total = 0 THEN 0 ELSE a.score * 100.0 / a.total END)
             >= COALESCE(json_extract(p.settings, '$.resultThresholds.good'), 60)
             THEN 'Good'
           ELSE 'Needs improvement'
         END,
         NULL, ?, ?
       FROM exam_attempts AS a
       CROSS JOIN academy_profile AS p
       WHERE a.id = ? AND a.status != 'InProgress'
       ON CONFLICT(attempt_id) DO NOTHING`,
    ).bind(prefixedUlid("res"), at, at, attemptId),
    rankUpdateStatement(database, attempt.exam_id).bind(attempt.exam_id, at, attempt.exam_id),
    auditInsertStatement(database, {
      actorUserId,
      action: "attempt_submitted",
      entity: "exam_attempt",
      entityId: attemptId,
      details: { status },
      ip: null,
      at,
    }),
  ]);
  return getAttempt(database, attemptId);
}

export async function finalizeOverdueAttempts(
  database: D1Database,
  now: Date,
  studentId?: string,
  examId?: string,
  limit = 200,
): Promise<number> {
  const predicates = ["status = 'InProgress'", "deadline_at <= ?"];
  const bindings: (string | number)[] = [now.toISOString()];
  if (studentId) {
    predicates.push("student_id = ?");
    bindings.push(studentId);
  }
  if (examId) {
    predicates.push("exam_id = ?");
    bindings.push(examId);
  }
  const overdue = await database.prepare(
    `SELECT id, exam_id AS examId FROM exam_attempts
     WHERE ${predicates.join(" AND ")} ORDER BY deadline_at, id LIMIT ?`,
  ).bind(...bindings, limit).all<{ id: string; examId: string }>();
  const rows = overdue.results;
  if (!rows) throw new Error("Overdue exam attempt query returned no result");
  if (rows.length === 0) return 0;

  const at = now.toISOString();
  const auditRows = JSON.stringify(rows.map((row) => ({
    id: prefixedUlid("aud"),
    resultId: prefixedUlid("res"),
    attemptId: row.id,
  })));
  const examValues = [...new Set(rows.map((row) => row.examId))];
  const examIdsJson = JSON.stringify(examValues);

  await database.batch([
    database.prepare(
      `UPDATE exam_attempts
       SET submitted_at = ?, status = 'AutoSubmitted',
           score = (
             SELECT COUNT(*) FROM exam_answers AS a
             INNER JOIN exam_questions AS q ON q.id = a.question_id
             WHERE a.attempt_id = exam_attempts.id
               AND a.selected_index = q.correct_index
           ),
           total = (SELECT COUNT(*) FROM exam_questions WHERE exam_id = exam_attempts.exam_id),
           updated_at = ?
       WHERE id IN (
         SELECT json_extract(json_each.value, '$.attemptId') FROM json_each(?)
       ) AND status = 'InProgress' AND deadline_at <= ?`,
    ).bind(at, at, auditRows, at),
    database.prepare(
      `INSERT INTO results
       (id, exam_id, student_id, attempt_id, score, total, percentage, rank,
        percentile, label, published_at, created_at, updated_at)
       SELECT json_extract(json_each.value, '$.resultId'),
         a.exam_id, a.student_id, a.id, a.score, a.total,
         CASE WHEN a.total = 0 THEN 0 ELSE ROUND(a.score * 100.0 / a.total, 1) END,
         1, 0,
         CASE
           WHEN (CASE WHEN a.total = 0 THEN 0 ELSE a.score * 100.0 / a.total END)
             >= COALESCE(json_extract(p.settings, '$.resultThresholds.excellent'), 85)
             THEN 'Excellent'
           WHEN (CASE WHEN a.total = 0 THEN 0 ELSE a.score * 100.0 / a.total END)
             >= COALESCE(json_extract(p.settings, '$.resultThresholds.good'), 60)
             THEN 'Good'
           ELSE 'Needs improvement'
         END,
         NULL, ?, ?
       FROM json_each(?)
       INNER JOIN exam_attempts AS a ON a.id = json_extract(json_each.value, '$.attemptId')
       CROSS JOIN academy_profile AS p
       WHERE a.status = 'AutoSubmitted'
       ON CONFLICT(attempt_id) DO NOTHING`,
    ).bind(at, at, auditRows),
    database.prepare(
      `WITH ranked AS (
         SELECT id,
           RANK() OVER (PARTITION BY exam_id ORDER BY score DESC) AS computed_rank,
           ROUND(
             100.0 * (SELECT COUNT(*) FROM results AS lower_result
               WHERE lower_result.exam_id = current.exam_id
                 AND lower_result.score < current.score)
               / COUNT(*) OVER (PARTITION BY exam_id), 1
           ) AS computed_percentile
         FROM results AS current
         WHERE exam_id IN (SELECT json_each.value FROM json_each(?))
       )
       UPDATE results
       SET rank = (SELECT computed_rank FROM ranked WHERE ranked.id = results.id),
           percentile = (SELECT computed_percentile FROM ranked WHERE ranked.id = results.id),
           updated_at = ?
       WHERE exam_id IN (SELECT json_each.value FROM json_each(?))`,
    ).bind(examIdsJson, at, examIdsJson),
    database.prepare(
      `INSERT INTO audit_log
       (id, actor_user_id, action, entity, entity_id, details, ip, at, created_at, updated_at)
       SELECT json_extract(json_each.value, '$.id'), NULL, 'attempt_submitted', 'exam_attempt',
         json_extract(json_each.value, '$.attemptId'), '{"status":"AutoSubmitted"}', NULL, ?, ?, ?
       FROM json_each(?)
       WHERE EXISTS (
         SELECT 1 FROM exam_attempts
         WHERE id = json_extract(json_each.value, '$.attemptId') AND status = 'AutoSubmitted'
       )`,
    ).bind(at, at, at, auditRows),
  ]);
  return rows.length;
}

export async function finalizeAllOverdueAttempts(
  database: D1Database,
  now: Date,
  studentId?: string,
  examId?: string,
): Promise<void> {
  while (await finalizeOverdueAttempts(database, now, studentId, examId) === 200) {
    // Continue in bounded batches for reads; the cron caller intentionally runs only one batch.
  }
}
