import { describe, expect, it } from "vitest";
import { deleteExpiredRateLimits, deleteExpiredSessions } from "../src/index.js";
import { database, getFixtures } from "./helpers/fixtures.js";
import { finalizeOverdueAttempts } from "../src/exams/grading.js";

describe("scheduled session cleanup", () => {
  it("deletes no more than 200 expired rows per run", async () => {
    const { users } = getFixtures();
    const now = new Date();
    const old = new Date(now.getTime() - 9 * 60 * 60 * 1000).toISOString();
    await database
      .prepare(
        `WITH RECURSIVE sequence(value) AS (
           VALUES (1)
           UNION ALL
           SELECT value + 1 FROM sequence WHERE value < 205
         )
         INSERT INTO sessions
           (id, token_hash, user_id, created_at, updated_at, last_seen_at, expires_at)
         SELECT 'test-session-' || value, 'expired-token-' || value, ?,
                ?, ?, ?, ?
         FROM sequence`,
      )
      .bind(users.admin.id, old, old, old, old)
      .run();

    await deleteExpiredSessions(database, now);
    const remaining = await database
      .prepare("SELECT COUNT(*) AS count FROM sessions WHERE token_hash LIKE 'expired-token-%'")
      .first<{ count: number }>();
    expect(remaining?.count).toBe(5);
  });

  it("deletes no more than 200 expired rate-limit rows per run", async () => {
    const now = new Date();
    const oldWindow = now.getTime() - 48 * 60 * 60 * 1000;
    await database
      .prepare(
        `WITH RECURSIVE sequence(value) AS (
           VALUES (1)
           UNION ALL
           SELECT value + 1 FROM sequence WHERE value < 205
         )
         INSERT INTO rate_limits (key, window_start, count)
         SELECT 'expired-rate-limit-' || value, ?, 1 FROM sequence`,
      )
      .bind(oldWindow)
      .run();

    await deleteExpiredRateLimits(database, now);
    const remaining = await database
      .prepare("SELECT COUNT(*) AS count FROM rate_limits WHERE key LIKE 'expired-rate-limit-%'")
      .first<{ count: number }>();
    expect(remaining?.count).toBe(5);
  });

  describe("scheduled exam finalization", () => {
    it("finalizes no more than 200 overdue attempts per run", async () => {
      const fixtures = getFixtures();
      const now = new Date();
      const old = new Date(now.getTime() - 60 * 60 * 1000).toISOString();
      await database.batch([
        database.prepare(
          `INSERT INTO exams
           (id, title, subject, scheduled_at, duration_minutes, status, created_by, created_at, updated_at)
           VALUES ('sweep-exam', 'Sweep exam', 'Testing', ?, 30, 'Scheduled', ?, ?, ?)`,
        ).bind(old, fixtures.users.admin.id, old, old),
        database.prepare(
          `WITH RECURSIVE sequence(value) AS (
             VALUES (1)
             UNION ALL
             SELECT value + 1 FROM sequence WHERE value < 205
           )
           INSERT INTO students
           (id, prn, name, phone, course_id, batch_id, joined_on, created_at, updated_at)
           SELECT 'sweep-student-' || value, 'SWEEP-' || value, 'Sweep student',
             '0000000000', ?, ?, ?, ?, ? FROM sequence`,
        ).bind(fixtures.courseId, fixtures.batchId, old.slice(0, 10), old, old),
        database.prepare(
          `INSERT INTO exam_attempts
           (id, exam_id, student_id, started_at, deadline_at, status, violation_count, created_at, updated_at)
           SELECT 'sweep-attempt-' || rowid, 'sweep-exam', id, ?, ?, 'InProgress', 0, ?, ?
           FROM students WHERE id LIKE 'sweep-student-%'`,
        ).bind(old, old, old, old),
      ]);

      await expect(finalizeOverdueAttempts(database, now)).resolves.toBe(200);
      const remaining = await database.prepare(
        "SELECT COUNT(*) AS count FROM exam_attempts WHERE exam_id = 'sweep-exam' AND status = 'InProgress'",
      ).first<{ count: number }>();
      const finalized = await database.prepare(
        "SELECT COUNT(*) AS count FROM exam_attempts WHERE exam_id = 'sweep-exam' AND status = 'AutoSubmitted'",
      ).first<{ count: number }>();
      expect(remaining?.count).toBe(5);
      expect(finalized?.count).toBe(200);
    });
  });
});
