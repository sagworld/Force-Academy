import { SELF } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { istDateKey } from "../../../shared/dates.js";
import { database, getFixtures, testOrigin } from "./helpers/fixtures.js";
import { expectRoleMatrix, type MatrixActor, type RoleMatrixStatuses } from "./helpers/role-matrix.js";

const readStatuses: RoleMatrixStatuses = {
  unauthenticated: 401, admin: 200, teacher: 404, student: 200,
};

function actor(role: "admin" | "teacher" | "student"): MatrixActor {
  const found = getFixtures().actors.find((item) => item.role === role);
  if (!found) throw new Error(`Missing ${role} fixture`);
  return found;
}

function request(
  path: string,
  who: MatrixActor = { role: "unauthenticated" },
  options: { method?: string; body?: unknown; idempotencyKey?: string } = {},
): Promise<Response> {
  const headers = new Headers({ Origin: testOrigin });
  if (who.cookie) headers.set("Cookie", who.cookie);
  if (options.body !== undefined) {
    headers.set("Content-Type", "application/json");
  }
  if (options.idempotencyKey) headers.set("Idempotency-Key", options.idempotencyKey);
  return SELF.fetch(`${testOrigin}${path}`, {
    method: options.method ?? "GET",
    headers,
    ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
  });
}

async function data<T>(response: Response): Promise<T> {
  const body = await response.json() as { data: T };
  return body.data;
}

function today(): string {
  return istDateKey(new Date(), "Asia/Kolkata");
}

function paidBody(studentId: string, amountPaise: number, description = "Fee payment") {
  return {
    studentId, amountPaise, status: "Paid", method: "UPI", description,
  };
}

async function setPlan(studentId: string, totalPaise: number): Promise<void> {
  const response = await request(`/api/v1/fees/plans/${studentId}`, actor("admin"), {
    method: "PUT", body: { totalPaise },
  });
  expect(response.status).toBe(200);
}

describe("B5 fees and payments APIs", () => {
  it("enforces role scope for payment, plan, summary, overview, and receipt reads", async () => {
    const fixtures = getFixtures();
    const ownPayment = await request("/api/v1/fees/payments", actor("admin"), {
      method: "POST",
      body: paidBody(fixtures.users.student.studentId!, 100),
    });
    expect(ownPayment.status).toBe(201);
    const payment = await data<{ id: string }>(ownPayment);
    await expectRoleMatrix(fixtures.actors, readStatuses, (who) =>
      request("/api/v1/fees/payments", who));
    await expectRoleMatrix(fixtures.actors, {
      unauthenticated: 401, admin: 200, teacher: 404, student: 200,
    }, (who) => request(`/api/v1/fees/payments/${payment.id}/receipt`, who));
    const ownList = await request("/api/v1/fees/payments", actor("student"));
    expect(ownList.status).toBe(200);
    const ownRows = await ownList.json() as { data: Array<{ id: string; studentId: string }> };
    expect(ownRows.data).toHaveLength(1);
    expect(ownRows.data[0]).toMatchObject({
      id: payment.id,
      studentId: fixtures.users.student.studentId,
    });
    expect((await request("/api/v1/fees/summary", actor("student"))).status).toBe(200);
    expect((await request(`/api/v1/fees/summary?studentId=${fixtures.target.studentId}`, actor("student"))).status).toBe(404);
    expect((await request("/api/v1/fees/overview", actor("teacher"))).status).toBe(404);
    expect((await request(`/api/v1/fees/plans/${fixtures.target.studentId}`, actor("student"))).status).toBe(404);
    expect((await request("/api/v1/fees/plans/not-a-student", actor("admin"))).status).toBe(404);
  });

  it("computes balances with and without a plan and records overpayment", async () => {
    const { users } = getFixtures();
    const noPlanResponse = await request("/api/v1/fees/payments", actor("admin"), {
      method: "POST", body: paidBody(users.student.studentId!, 500),
    });
    expect(noPlanResponse.status).toBe(201);
    const noPlanPayment = await data<{ balanceAfterPaise: number | null; overpaidPaise: number }>(noPlanResponse);
    expect(noPlanPayment.balanceAfterPaise).toBeNull();
    expect(noPlanPayment.overpaidPaise).toBe(0);
    const noPlanSummary = await data<{ totalPaise: number | null; balancePaise: number | null; feeStatus: string }>(
      await request(`/api/v1/fees/summary?studentId=${users.student.studentId}`, actor("admin")),
    );
    expect(noPlanSummary).toMatchObject({
      totalPaise: null, balancePaise: null, feeStatus: "No plan",
    });

    await setPlan(users.student.studentId!, 1000);
    const response = await request("/api/v1/fees/payments", actor("admin"), {
      method: "POST", body: paidBody(users.student.studentId!, 800),
    });
    expect(response.status).toBe(201);
    const payment = await data<{ balanceAfterPaise: number; overpaidPaise: number }>(response);
    expect(payment.balanceAfterPaise).toBe(0);
    expect(payment.overpaidPaise).toBe(300);
    const summary = await data<{
      totalPaise: number; paidPaise: number; balancePaise: number;
      overpaidPaise: number; feeStatus: string; lastPaymentOn: string;
    }>(await request(`/api/v1/fees/summary?studentId=${users.student.studentId}`, actor("admin")));
    expect(summary).toEqual({
      totalPaise: 1000, paidPaise: 1300, balancePaise: 0,
      overpaidPaise: 300, feeStatus: "Paid up", lastPaymentOn: today(),
    });
  });

  it("rejects future paid dates and keeps Paid records immutable", async () => {
    const tomorrow = new Date(`${today()}T12:00:00.000Z`);
    tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
    const future = tomorrow.toISOString().slice(0, 10);
    const fixtures = getFixtures();
    const rejected = await request("/api/v1/fees/payments", actor("admin"), {
      method: "POST",
      body: { ...paidBody(fixtures.users.student.studentId!, 100), paidOn: future },
    });
    expect(rejected.status).toBe(400);

    const created = await request("/api/v1/fees/payments", actor("admin"), {
      method: "POST", body: paidBody(fixtures.users.student.studentId!, 100),
    });
    const payment = await data<{ id: string }>(created);
    expect((await request(`/api/v1/fees/payments/${payment.id}`, actor("admin"), {
      method: "PUT", body: { description: "corrected" },
    })).status).toBe(409);
  });

  it("marks due payments Paid, assigns a receipt, then voids them out of totals", async () => {
    const { users } = getFixtures();
    await setPlan(users.student.studentId!, 1000);
    const created = await request("/api/v1/fees/payments", actor("admin"), {
      method: "POST",
      body: {
        studentId: users.student.studentId!, amountPaise: 700, status: "Pending",
        method: "Cash", description: "Installment", dueOn: today(),
      },
    });
    expect(created.status).toBe(201);
    const pending = await data<{ id: string; receiptNo: string | null }>(created);
    expect(pending.receiptNo).toBeNull();
    expect((await request(`/api/v1/fees/payments/${pending.id}/receipt`, actor("admin"))).status).toBe(404);
    expect((await request(`/api/v1/fees/payments/${pending.id}`, actor("admin"), {
      method: "PUT", body: { description: "Updated installment", amountPaise: 700 },
    })).status).toBe(200);
    const marked = await request(`/api/v1/fees/payments/${pending.id}/mark-paid`, actor("admin"), {
      method: "POST", body: { method: "Cash" },
    });
    expect(marked.status).toBe(200);
    const paid = await data<{
      receiptNo: string; paidOn: string; balanceAfterPaise: number; overpaidPaise: number;
    }>(marked);
    expect(paid.receiptNo).toMatch(/^SCA-\d{6}-\d{4}$/);
    expect(paid.paidOn).toBe(today());
    expect(paid).toMatchObject({ balanceAfterPaise: 300, overpaidPaise: 0 });

    const voided = await request(`/api/v1/fees/payments/${pending.id}/void`, actor("admin"), {
      method: "POST", body: { reason: "Entered incorrectly" },
    });
    expect(voided.status).toBe(200);
    expect(await data<{ status: string; receiptNo: string | null }>(voided)).toMatchObject({
      status: "Void", receiptNo: paid.receiptNo,
    });
    const summary = await data<{ paidPaise: number; balancePaise: number }>(
      await request(`/api/v1/fees/summary?studentId=${users.student.studentId}`, actor("admin")),
    );
    expect(summary).toMatchObject({ paidPaise: 0, balancePaise: 1000 });
    expect((await request(`/api/v1/fees/payments/${pending.id}/receipt`, actor("admin"))).status).toBe(404);
    expect((await request(`/api/v1/fees/payments/${pending.id}`, actor("admin"), {
      method: "DELETE",
    })).status).toBe(404);
  });

  it("returns an existing payment for the same body after a date change and rejects changed bodies", async () => {
    const studentId = getFixtures().users.student.studentId!;
    const key = crypto.randomUUID();
    const body = paidBody(studentId, 1200, "Registration");
    const first = await request("/api/v1/fees/payments", actor("admin"), {
      method: "POST", body, idempotencyKey: key,
    });
    expect(first.status).toBe(201);
    const firstPayment = await data<{ id: string }>(first);
    const id = firstPayment.id;
    await database.prepare(
      "UPDATE payments SET paid_on = ?, receipt_no = ? WHERE id = ?",
    ).bind("2024-01-01", "SCA-202401-0001", id).run();
    const repeated = await request("/api/v1/fees/payments", actor("admin"), {
      method: "POST", body, idempotencyKey: key,
    });
    expect(repeated.status).toBe(200);
    expect(await data<{ id: string; paidOn: string }>(repeated)).toMatchObject({
      id, paidOn: "2024-01-01",
    });
    expect((await request("/api/v1/fees/payments", actor("admin"), {
      method: "POST", body: paidBody(studentId, 1300, "Registration"), idempotencyKey: key,
    })).status).toBe(409);
  });

  it("serializes concurrent paid payments with unique receipts and statement-time balances", async () => {
    const studentId = getFixtures().users.student.studentId!;
    await setPlan(studentId, 1000);
    const responses = await Promise.all([
      request("/api/v1/fees/payments", actor("admin"), {
        method: "POST", body: paidBody(studentId, 700, "Concurrent A"),
      }),
      request("/api/v1/fees/payments", actor("admin"), {
        method: "POST", body: paidBody(studentId, 700, "Concurrent B"),
      }),
    ]);
    expect(responses.map((response) => response.status)).toEqual([201, 201]);
    const payments = await Promise.all(responses.map((response) => data<{
      receiptNo: string; balanceAfterPaise: number; overpaidPaise: number;
    }>(response)));
    expect(new Set(payments.map((payment) => payment.receiptNo)).size).toBe(2);
    expect(payments.map((payment) => payment.balanceAfterPaise).sort((a, b) => a - b)).toEqual([0, 300]);
    expect(payments.map((payment) => payment.overpaidPaise).sort((a, b) => a - b)).toEqual([0, 400]);
  });

  it("returns authoritative receipt details and supports payment filters and pagination", async () => {
    const { users } = getFixtures();
    await request("/api/v1/fees/payments", actor("admin"), {
      method: "POST", body: paidBody(users.student.studentId!, 100, "First"),
    });
    await request("/api/v1/fees/payments", actor("admin"), {
      method: "POST",
      body: {
        studentId: users.student.studentId!, amountPaise: 200, status: "Pending",
        method: "Bank", description: "Second",
      },
    });
    const list = await request(
      `/api/v1/fees/payments?status=Paid&method=UPI&from=${today()}&to=${today()}&page=1&pageSize=1`,
      actor("admin"),
    );
    expect(list.status).toBe(200);
    const page = await list.json() as { data: Array<{ description: string }>; meta: { total: number; pageSize: number } };
    expect(page.data).toHaveLength(1);
    expect(page.meta).toMatchObject({ total: 1, pageSize: 1 });
    const id = (await request("/api/v1/fees/payments?status=Paid", actor("admin"))
      .then((response) => response.json()) as { data: Array<{ id: string }> }).data[0]!.id;
    const receipt = await data<Record<string, unknown>>(
      await request(`/api/v1/fees/payments/${id}/receipt`, actor("admin")),
    );
    expect(receipt).toHaveProperty("receiptNo");
    expect(receipt).toHaveProperty("student.name", users.student.name);
    expect(receipt).toHaveProperty("academy.name");
  });

  it("returns grouped fee overview rows with search, batch, fee status, and pagination", async () => {
    const fixtures = getFixtures();
    await setPlan(fixtures.users.student.studentId!, 1000);
    const response = await request(
      `/api/v1/fees/overview?batchId=${fixtures.batchId}&search=${encodeURIComponent(fixtures.users.student.name)}&feeStatus=Fee%20due&page=1&pageSize=1&sort=name:asc`,
      actor("admin"),
    );
    expect(response.status).toBe(200);
    const result = await response.json() as {
      data: Array<{ studentId: string; totalPaise: number; paidPaise: number; balancePaise: number; feeStatus: string }>;
      meta: { total: number; pageSize: number };
    };
    expect(result.data).toHaveLength(1);
    expect(result.data[0]).toMatchObject({
      studentId: fixtures.users.student.studentId,
      totalPaise: 1000, paidPaise: 0, balancePaise: 1000, feeStatus: "Fee due",
    });
    expect(result.meta).toMatchObject({ total: 1, pageSize: 1 });
  });

  it("saves itemized fees and bills enabled Mess or Hostel services once per month", async () => {
    const studentId = getFixtures().users.student.studentId!;
    const rates = await request("/api/v1/fees/settings", actor("admin"), {
      method: "PUT", body: { messMonthlyPaise: 50000, hostelMonthlyPaise: 25000, otherFeePaise: 8000 },
    });
    expect(rates.status).toBe(200);
    const newPlan = await data<{ totalPaise: number | null; otherDefaultFeePaise: number }>(
      await request(`/api/v1/fees/plans/${studentId}`, actor("admin")),
    );
    expect(newPlan).toMatchObject({ totalPaise: null, otherDefaultFeePaise: 8000 });
    const savedPlan = await request(`/api/v1/fees/plans/${studentId}/itemized`, actor("admin"), {
      method: "PUT",
      body: {
        courseFeePaise: 100000,
        booksFeePaise: 1500, booksDescription: "Course books",
        kitFeePaise: 0, kitDescription: "Kit",
        otherFeePaise: 0, otherDescription: "Other fee",
        messEnabled: true, messMonthlyPaise: 50000,
        hostelEnabled: false, hostelMonthlyPaise: 25000,
      },
    });
    expect(savedPlan.status).toBe(200);
    expect(await data<{
      totalPaise: number;
      otherDefaultFeePaise: number;
      charges: Array<{ category: string; amountPaise: number }>;
    }>(savedPlan))
      .toMatchObject({
        totalPaise: 101500,
        otherDefaultFeePaise: 8000,
        charges: expect.arrayContaining([
          expect.objectContaining({ category: "Course", amountPaise: 100000 }),
          expect.objectContaining({ category: "Books", amountPaise: 1500 }),
        ]),
      });
    const studentPlan = await request(`/api/v1/fees/plans/${studentId}`, actor("student"));
    expect(studentPlan.status).toBe(200);
    expect((await data<{ charges: Array<{ category: string }> }>(studentPlan)).charges)
      .toEqual(expect.arrayContaining([
        expect.objectContaining({ category: "Course" }),
        expect.objectContaining({ category: "Books" }),
      ]));
    expect((await request("/api/v1/fees/settings", actor("teacher"))).status).toBe(404);

    const previewPath = "/api/v1/fees/monthly/preview?month=2026-12";
    const before = await data<{ studentsToAdd: number; chargesToAdd: number; amountToAddPaise: number }>(
      await request(previewPath, actor("admin")),
    );
    expect(before).toMatchObject({ studentsToAdd: 1, chargesToAdd: 1, amountToAddPaise: 50000 });
    const generated = await request("/api/v1/fees/monthly/generate", actor("admin"), {
      method: "POST", body: { month: "2026-12" },
    });
    expect(generated.status).toBe(200);
    expect(await data<{ chargesToAdd: number; alreadyGeneratedCount: number; alreadyGeneratedPaise: number }>(generated))
      .toMatchObject({ chargesToAdd: 0, alreadyGeneratedCount: 1, alreadyGeneratedPaise: 50000 });

    const repeated = await request("/api/v1/fees/monthly/generate", actor("admin"), {
      method: "POST", body: { month: "2026-12" },
    });
    expect(repeated.status).toBe(200);
    const summary = await data<{ totalPaise: number; balancePaise: number }>(
      await request(`/api/v1/fees/summary?studentId=${studentId}`, actor("admin")),
    );
    expect(summary).toMatchObject({ totalPaise: 151500, balancePaise: 151500 });
  });
});
