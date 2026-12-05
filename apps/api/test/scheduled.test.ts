import { describe, expect, it } from "vitest";
import { deleteExpiredSessions } from "../src/index.js";
import { database, getFixtures } from "./helpers/fixtures.js";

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
});
