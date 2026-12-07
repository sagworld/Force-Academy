import { env as workerEnv } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { istDateKey } from "../../../shared/dates.js";
import { createApp } from "../src/index.js";
import { database, getFixtures, testOrigin } from "./helpers/fixtures.js";

interface CapturedQuery {
  sql: string;
  bindings: unknown[];
}

interface QueryPlanRow {
  detail: string;
}

const largeTables = ["students", "attendance", "payments", "audit_log", "sessions"] as const;
const sqlKeywords = new Set([
  "where", "inner", "left", "right", "full", "cross", "join", "on", "order", "group",
  "limit", "offset", "having", "union",
]);

function instrumentDatabase(
  target: D1Database,
  captured: CapturedQuery[],
): D1Database {
  return new Proxy(target, {
    get(databaseTarget, property) {
      if (property === "prepare") {
        return (sql: string) => {
          const statement = databaseTarget.prepare(sql);
          let bindings: unknown[] = [];
          let recorded = false;
          const record = () => {
            if (recorded) return;
            captured.push({ sql, bindings });
            recorded = true;
          };
          return new Proxy(statement, {
            get(statementTarget, method) {
              if (method === "bind") {
                return (...values: unknown[]) => {
                  bindings = values;
                  record();
                  return statementTarget.bind(...values);
                };
              }
              if (["first", "all", "raw", "run"].includes(String(method))) {
                return (...args: unknown[]) => {
                  record();
                  const execute = Reflect.get(statementTarget, method, statementTarget) as
                    (...values: unknown[]) => unknown;
                  return execute.apply(statementTarget, args);
                };
              }
              const value = Reflect.get(statementTarget, method, statementTarget);
              return typeof value === "function" ? value.bind(statementTarget) : value;
            },
          });
        };
      }
      const value = Reflect.get(databaseTarget, property, databaseTarget);
      return typeof value === "function" ? value.bind(databaseTarget) : value;
    },
  });
}

function aliasesForTable(sql: string, table: string): string[] {
  const aliases: string[] = [];
  const expression = new RegExp(
    `\\b(?:FROM|JOIN)\\s+${table}\\s+(?:AS\\s+)?([A-Za-z_][A-Za-z0-9_]*)`,
    "gi",
  );
  for (const match of sql.matchAll(expression)) {
    const alias = match[1];
    if (!sqlKeywords.has(alias.toLowerCase())) aliases.push(alias);
  }
  return aliases;
}

function scannedLargeTables(sql: string, details: string[]): string[] {
  const scans: string[] = [];
  for (const table of largeTables) {
    const aliases = aliasesForTable(sql, table);
    const identifiers = [table, ...aliases].map((value) =>
      value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
    );
    const scanPattern = new RegExp(`\\bSCAN\\s+(?:TABLE\\s+)?(?:${identifiers.join("|")})\\b`, "i");
    if (details.some((detail) =>
      scanPattern.test(detail) && !/\bUSING (?:COVERING )?INDEX\b/i.test(detail),
    )) {
      scans.push(table);
    }
  }
  return scans;
}

async function seedLargeTables(): Promise<void> {
  const { users, courseId, batchId } = getFixtures();
  const now = new Date().toISOString();
  const today = istDateKey(new Date(), "Asia/Kolkata");
  await database.batch([
    database.prepare(
      `WITH RECURSIVE sequence(value) AS (
         VALUES (1)
         UNION ALL SELECT value + 1 FROM sequence WHERE value < 300
       )
       INSERT INTO students
         (id, prn, name, phone, course_id, batch_id, joined_on, created_at, updated_at)
       SELECT 'plan-student-' || value, 'PLAN-' || value, 'Plan student',
         '0000000000', ?, ?, ?, ?, ?
       FROM sequence`,
    ).bind(courseId, batchId, today, now, now),
    database.prepare(
      `INSERT INTO attendance
         (id, student_id, batch_id, date, status, marked_by, marked_at, created_at, updated_at)
       SELECT 'plan-attendance-' || id, id, ?, ?, 'Present', ?, ?, ?, ?
       FROM students WHERE id LIKE 'plan-student-%'`,
    ).bind(batchId, today, users.admin.id, now, now, now),
    database.prepare(
      `INSERT INTO payments
         (id, student_id, receipt_no, amount_paise, status, paid_on, method, description,
          balance_after_paise, created_by, created_at, updated_at)
       SELECT 'plan-payment-' || id, id, 'PLAN-RECEIPT-' || id, 1000, 'Paid', ?,
         'Cash', 'Query plan seed', 0, ?, ?, ?
       FROM students WHERE id LIKE 'plan-student-%'`,
    ).bind(today, users.admin.id, now, now),
    database.prepare(
      `INSERT INTO audit_log
         (id, actor_user_id, action, entity, entity_id, details, ip, at, created_at, updated_at)
       SELECT 'plan-audit-' || id, ?, 'query_plan_seed', 'student', id, '{}', NULL, ?, ?, ?
       FROM students WHERE id LIKE 'plan-student-%'`,
    ).bind(users.admin.id, now, now, now),
    database.prepare(
      `WITH RECURSIVE sequence(value) AS (
         VALUES (1)
         UNION ALL SELECT value + 1 FROM sequence WHERE value < 300
       )
       INSERT INTO sessions
         (id, token_hash, user_id, created_at, updated_at, last_seen_at, expires_at)
       SELECT 'plan-session-' || value, 'plan-token-' || value, ?, ?, ?, ?, ?
       FROM sequence`,
    ).bind(users.admin.id, now, now, now, new Date(Date.now() + 3600000).toISOString()),
    database.prepare(
      `INSERT INTO exams
         (id, title, subject, scheduled_at, duration_minutes, status, created_by, created_at, updated_at)
       VALUES ('plan-exam', 'Query plan exam', 'Testing', ?, 30, 'Scheduled', ?, ?, ?)`,
    ).bind(new Date(Date.now() + 3600000).toISOString(), users.admin.id, now, now),
    database.prepare(
      "INSERT INTO exam_batches (exam_id, batch_id) VALUES ('plan-exam', ?)",
    ).bind(batchId),
  ]);
}

describe("D1 list and dashboard query plans", () => {
  it("reports full scans of large tables for every list and dashboard query", async () => {
    const fixtures = getFixtures();
    const captured: CapturedQuery[] = [];
    const instrumentedDb = instrumentDatabase(database, captured);
    const app = createApp();
    const requestEnv = new Proxy(workerEnv, {
      get(target, property) {
        if (property === "DB") return instrumentedDb;
        const value = Reflect.get(target, property, target);
        return typeof value === "function" ? value.bind(target) : value;
      },
    });
    const today = istDateKey(new Date(), "Asia/Kolkata");
    await seedLargeTables();

    const requests: Array<{ path: string; role: "admin" | "teacher" | "student"; cookie: string }> = [];
    const add = (path: string, role: "admin" | "teacher" | "student") => {
      requests.push({ path, role, cookie: fixtures.users[role].cookie });
    };

    for (const resource of [
      "courses",
      "trainers",
      "batches",
      "students",
      "notices",
      "facilities",
      "timetable",
    ]) {
      for (const role of ["admin", "teacher", "student"] as const) {
        add(`/api/v1/${resource}?page=1&pageSize=20`, role);
      }
    }
    add("/api/v1/admissions?page=1&pageSize=20", "admin");
    for (const role of ["admin", "teacher", "student"] as const) {
      add(`/api/v1/attendance?page=1&pageSize=20`, role);
      add(`/api/v1/attendance/summary?from=${today}&to=${today}`, role);
      add(`/api/v1/notes?page=1&pageSize=20`, role);
      add(`/api/v1/exams?page=1&pageSize=20`, role);
      add(`/api/v1/results?page=1&pageSize=20`, role);
      add(`/api/v1/ground/logs?page=1&pageSize=20`, role);
      add("/api/v1/dashboard", role);
    }
    for (const role of ["admin", "teacher"] as const) {
      add(`/api/v1/attendance/roster?batchId=${fixtures.batchId}&date=${today}`, role);
      add(`/api/v1/ground/logs/compare?batchId=${fixtures.batchId}&date=${today}`, role);
    }
    for (const role of ["admin", "student"] as const) {
      add("/api/v1/fees/payments?page=1&pageSize=20", role);
    }
    add("/api/v1/fees/overview?page=1&pageSize=20", "admin");
    add("/api/v1/exams/plan-exam/attempts?page=1&pageSize=20", "admin");

    const routeQueries = new Map<string, CapturedQuery[]>();
    for (const request of requests) {
      const start = captured.length;
      const response = await app.fetch(
        new Request(`${testOrigin}${request.path}`, {
          headers: { Cookie: request.cookie },
        }),
        requestEnv,
      );
      expect(response.status, request.path).toBe(200);
      routeQueries.set(`${request.role} ${request.path}`, captured.slice(start));
    }

    const fullScans: Array<{ path: string; table: string; detail: string }> = [];
    for (const [path, queries] of routeQueries) {
      for (const query of queries) {
        if (!/^\s*(SELECT|WITH)\b/i.test(query.sql)) continue;
        const plan = await database
          .prepare(`EXPLAIN QUERY PLAN ${query.sql}`)
          .bind(...query.bindings)
          .all<QueryPlanRow>();
        const details = (plan.results ?? []).map((row) => row.detail);
        for (const table of scannedLargeTables(query.sql, details)) {
          fullScans.push({
            path,
            table,
            detail: details.find((detail) =>
              new RegExp(`\\bSCAN\\s+(?:TABLE\\s+)?${table}\\b`, "i").test(detail),
            ) ?? details.join("; "),
          });
        }
      }
    }

    console.log(JSON.stringify({ queryPlanFullScans: fullScans }));
    expect(routeQueries.size).toBe(requests.length);
    expect(fullScans).toEqual([]);
  });
});
