import { SELF } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import type { AuthenticatedUser } from "../src/bindings.js";
import { getRouteGuardRoles } from "../src/auth.js";
import { createApp } from "../src/index.js";
import { testOrigin } from "./helpers/fixtures.js";

type Role = AuthenticatedUser["role"];
type Access = readonly Role[] | "public";

const anySignedIn: readonly Role[] = ["admin", "teacher", "student", "prime"];
const adminOnly: readonly Role[] = ["admin"];
const managers: readonly Role[] = ["admin", "teacher"];
const primeOnly: readonly Role[] = ["prime"];
const expectedRoutes = new Map<string, Access>();

function route(method: string, path: string, access: Access): void {
  const key = `${method} ${path}`;
  if (expectedRoutes.has(key)) throw new Error(`Duplicate route inventory entry: ${key}`);
  expectedRoutes.set(key, access);
}

route("GET", "/api/v1/health", "public");
route("POST", "/api/v1/auth/login", "public");
route("POST", "/api/v1/auth/logout", anySignedIn);
route("GET", "/api/v1/auth/me", anySignedIn);
route("POST", "/api/v1/auth/change-password", anySignedIn);
route("POST", "/api/v1/users/:id/reset-password", adminOnly);
route("GET", "/api/v1/public/branding", "public");
route("GET", "/api/v1/public/branding/logo", "public");
route("GET", "/api/v1/connector/batches", "public");
route("POST", "/api/v1/connector/exams", "public");
route("GET", "/api/v1/connector/exams/:externalId", "public");
route("GET", "/api/v1/prime/academies", primeOnly);
route("POST", "/api/v1/prime/academies", primeOnly);
route("GET", "/api/v1/prime/academies/:id/batches", primeOnly);
route("GET", "/api/v1/prime/exams", primeOnly);
route("POST", "/api/v1/prime/exams", primeOnly);
route("POST", "/api/v1/prime/exams/:id/send", primeOnly);
route("POST", "/api/v1/prime/exams/:id/sync", primeOnly);
route("GET", "/api/v1/academy-profile", anySignedIn);
route("PUT", "/api/v1/academy-profile", adminOnly);
route("GET", "/api/v1/selections", adminOnly);
route("POST", "/api/v1/selections", adminOnly);
route("DELETE", "/api/v1/selections/:id", adminOnly);

for (const resource of [
  "courses",
  "trainers",
  "batches",
  "students",
  "notices",
  "facilities",
  "timetable",
]) {
  route("GET", `/api/v1/${resource}`, anySignedIn);
  route("GET", `/api/v1/${resource}/:id`, anySignedIn);
  route("POST", `/api/v1/${resource}`, resource === "notices" ? managers : adminOnly);
  route("PUT", `/api/v1/${resource}/:id`, adminOnly);
  route("DELETE", `/api/v1/${resource}/:id`, adminOnly);
}
for (const resource of ["courses", "trainers", "batches", "students"]) {
  route("POST", `/api/v1/${resource}/:id/restore`, adminOnly);
}
route("POST", "/api/v1/students/:id/reset-password", adminOnly);
route("POST", "/api/v1/trainers/:id/reset-password", adminOnly);

for (const [method, path] of [
  ["GET", "/api/v1/admissions"],
  ["GET", "/api/v1/admissions/:id"],
  ["POST", "/api/v1/admissions"],
  ["PUT", "/api/v1/admissions/:id"],
  ["DELETE", "/api/v1/admissions/:id"],
  ["POST", "/api/v1/admissions/:id/approve"],
  ["POST", "/api/v1/admissions/:id/unapprove"],
]) {
  route(method, path, adminOnly);
}

route("GET", "/api/v1/attendance", anySignedIn);
route("GET", "/api/v1/attendance/roster", managers);
route("POST", "/api/v1/attendance/batch-save", managers);
route("GET", "/api/v1/attendance/summary", anySignedIn);
route("GET", "/api/v1/attendance/:id", anySignedIn);
route("PUT", "/api/v1/attendance/:id", managers);
route("DELETE", "/api/v1/attendance/:id", adminOnly);

for (const [method, path] of [
  ["GET", "/api/v1/fees/payments"],
  ["POST", "/api/v1/fees/payments"],
  ["GET", "/api/v1/fees/payments/:id/receipt"],
  ["POST", "/api/v1/fees/payments/:id/mark-paid"],
  ["POST", "/api/v1/fees/payments/:id/void"],
  ["GET", "/api/v1/fees/payments/:id"],
  ["PUT", "/api/v1/fees/payments/:id"],
  ["GET", "/api/v1/fees/plans/:studentId"],
  ["PUT", "/api/v1/fees/plans/:studentId"],
  ["PUT", "/api/v1/fees/plans/:studentId/itemized"],
  ["GET", "/api/v1/fees/settings"],
  ["PUT", "/api/v1/fees/settings"],
  ["GET", "/api/v1/fees/monthly/preview"],
  ["POST", "/api/v1/fees/monthly/generate"],
  ["GET", "/api/v1/fees/summary"],
  ["GET", "/api/v1/fees/overview"],
]) {
  route(method, path, anySignedIn);
}

route("POST", "/api/v1/files", anySignedIn);
route("GET", "/api/v1/files/:id/content", anySignedIn);
route("POST", "/api/v1/notes", anySignedIn);
route("GET", "/api/v1/notes", anySignedIn);
route("GET", "/api/v1/notes/:id", anySignedIn);
route("PUT", "/api/v1/notes/:id", anySignedIn);
route("DELETE", "/api/v1/notes/:id", anySignedIn);
route("PATCH", "/api/v1/notes/:id/publication", anySignedIn);

for (const [method, path] of [
  ["GET", "/api/v1/exams"],
  ["POST", "/api/v1/exams"],
  ["GET", "/api/v1/exams/approval-queue"],
  ["POST", "/api/v1/exams/:id/approval"],
  ["GET", "/api/v1/exams/:id/attempts"],
  ["PUT", "/api/v1/exams/:id/questions"],
  ["POST", "/api/v1/exams/:id/status"],
  ["POST", "/api/v1/exams/:id/start"],
  ["GET", "/api/v1/exams/:id"],
  ["PUT", "/api/v1/exams/:id"],
  ["DELETE", "/api/v1/exams/:id"],
  ["PUT", "/api/v1/attempts/:id/answers"],
  ["POST", "/api/v1/attempts/:id/submit"],
  ["GET", "/api/v1/attempts/:id"],
  ["DELETE", "/api/v1/attempts/:id"],
  ["GET", "/api/v1/results"],
  ["GET", "/api/v1/results/:id"],
  ["POST", "/api/v1/exams/:id/results/publish"],
  ["POST", "/api/v1/exams/:id/results/unpublish"],
  ["GET", "/api/v1/ground/logs"],
  ["GET", "/api/v1/ground/logs/compare"],
  ["GET", "/api/v1/ground/logs/:id"],
  ["PUT", "/api/v1/ground/logs"],
  ["DELETE", "/api/v1/ground/logs/:id"],
  ["GET", "/api/v1/ground/targets"],
  ["PUT", "/api/v1/ground/targets"],
  ["GET", "/api/v1/dashboard"],
]) {
  route(method, path, method === "POST" && path === "/api/v1/exams"
    ? adminOnly
    : method === "GET" && path === "/api/v1/exams/approval-queue"
      || method === "POST" && path === "/api/v1/exams/:id/approval"
      ? managers
      : anySignedIn);
}

const productionRoutes = createApp().routes.filter(
  (registered) =>
    registered.method !== "ALL" &&
    registered.path.startsWith("/api/v1/"),
);
const routeKeys = new Set(
  productionRoutes.map((registered) => `${registered.method} ${registered.path}`),
);

describe("API route inventory", () => {
  it("protects every registered route with its expected roles or explicit public access", () => {
    expect([...routeKeys].sort()).toEqual([...expectedRoutes.keys()].sort());

    for (const [key, access] of expectedRoutes) {
      const [method, path] = key.split(" ", 2);
      const registrations = productionRoutes.filter(
        (registered) => registered.method === method && registered.path === path,
      );
      const guards = registrations
        .map((registered) => getRouteGuardRoles(registered.handler))
        .filter((roles): roles is readonly Role[] => roles !== undefined);

      if (access === "public") {
        expect(guards, key).toHaveLength(0);
      } else {
        expect(guards, key).toHaveLength(1);
        expect([...guards[0]].sort(), key).toEqual([...access].sort());
      }
    }
  });

  it("enforces the exact Origin check on every non-GET API route", async () => {
    const mutations = [...new Set(
      productionRoutes
        .filter(({ method }) => method !== "GET")
        .map(({ method, path }) => `${method} ${path}`),
    )];
    expect(mutations.length).toBeGreaterThan(0);

    for (const key of mutations) {
      const separator = key.indexOf(" ");
      const method = key.slice(0, separator);
      const path = key
        .slice(separator + 1)
        .replace(/:[A-Za-z0-9_]+/g, "route-id");
      const response = await SELF.fetch(`${testOrigin}${path}`, {
        method,
        headers: { Origin: "https://untrusted.example" },
      });
      expect(response.status, key).toBe(403);
    }
  });
});
