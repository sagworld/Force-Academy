import { SELF } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { database, getFixtures, testOrigin } from "./helpers/fixtures.js";
import { expectRoleMatrix, type MatrixActor } from "./helpers/role-matrix.js";

function request(
  path: string,
  actor: MatrixActor,
  method = "GET",
  body?: unknown,
): Promise<Response> {
  const headers = new Headers({ Origin: testOrigin });
  if (actor.cookie) headers.set("Cookie", actor.cookie);
  if (body !== undefined) headers.set("Content-Type", "application/json");
  return SELF.fetch(`${testOrigin}${path}`, {
    method,
    headers,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

describe("student selections", () => {
  it("allows only admins to list selections", async () => {
    await expectRoleMatrix(getFixtures().actors, {
      unauthenticated: 401,
      admin: 200,
      teacher: 403,
      student: 403,
    }, (actor) => request("/api/v1/selections", actor));
  });

  it("allows one student to have different posts, rejects duplicate posts, and deletes entries", async () => {
    const fixtures = getFixtures();
    const admin: MatrixActor = {
      role: "admin",
      cookie: fixtures.users.admin.cookie,
    };
    const studentId = fixtures.users.student.studentId;
    if (!studentId) throw new Error("Student fixture has no student ID");

    const first = await request("/api/v1/selections", admin, "POST", {
      studentId,
      post: "Forward",
    });
    expect(first.status).toBe(201);
    const firstRecord = (await first.json() as { data: { id: string; studentName: string; post: string } }).data;
    expect(firstRecord).toMatchObject({ studentName: "student user", post: "Forward" });

    const second = await request("/api/v1/selections", admin, "POST", {
      studentId,
      post: "Captain",
    });
    expect(second.status).toBe(201);

    const duplicate = await request("/api/v1/selections", admin, "POST", {
      studentId,
      post: "forward",
    });
    expect(duplicate.status).toBe(409);

    const listed = await request("/api/v1/selections", admin);
    expect(listed.status).toBe(200);
    const records = (await listed.json() as { data: Array<{ id: string; studentId: string; post: string }> }).data;
    expect(records).toHaveLength(2);
    expect(records.every((record) => record.studentId === studentId)).toBe(true);

    const deleted = await request(`/api/v1/selections/${firstRecord.id}`, admin, "DELETE");
    expect(deleted.status).toBe(204);
    const remaining = await database.prepare(
      "SELECT post FROM student_selections WHERE student_id = ?",
    ).bind(studentId).all<{ post: string }>();
    expect(remaining.results).toEqual([{ post: "Captain" }]);
  });

  it("rejects inactive and missing students", async () => {
    const fixtures = getFixtures();
    const admin: MatrixActor = {
      role: "admin",
      cookie: fixtures.users.admin.cookie,
    };
    const missing = await request("/api/v1/selections", admin, "POST", {
      studentId: "stu-missing",
      post: "Forward",
    });
    expect(missing.status).toBe(404);

    const studentId = fixtures.users.student.studentId;
    if (!studentId) throw new Error("Student fixture has no student ID");
    await database.prepare("UPDATE students SET status = 'Inactive' WHERE id = ?").bind(studentId).run();
    const inactive = await request("/api/v1/selections", admin, "POST", {
      studentId,
      post: "Forward",
    });
    expect(inactive.status).toBe(404);
  });
});
