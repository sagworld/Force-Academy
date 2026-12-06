import { Hono } from "hono";
import type { AppEnvironment, WorkerBindings } from "./bindings.js";
import { registerAuthRoutes } from "./auth-routes.js";
import { registerAdmissionRoutes } from "./admissions/routes.js";
import { registerAttendanceRoutes } from "./attendance/routes.js";
import { registerFeeRoutes } from "./fees/routes.js";
import { registerFileRoutes } from "./files/routes.js";
import { sweepR2Files } from "./files/service.js";
import { registerExamRoutes } from "./exams/routes.js";
import { finalizeOverdueAttempts } from "./exams/grading.js";
import { registerNoteRoutes } from "./notes/routes.js";
import { sessionMiddleware } from "./auth.js";
import { errorResponse, handleApiError } from "./errors.js";
import { registerMasterDataRoutes } from "./master-data/routes.js";
import { registerResultRoutes } from "./results/routes.js";
import { registerGroundRoutes } from "./ground/routes.js";
import { registerDashboardRoutes } from "./dashboard/routes.js";

const contentSecurityPolicy = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "img-src 'self' data: blob:",
  "worker-src 'self' blob:",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "frame-ancestors 'none'",
  "form-action 'self'",
  "font-src 'self' https://fonts.gstatic.com",
].join("; ");

export function createApp(includeTestRoutes = false) {
  const app = new Hono<AppEnvironment>();

  app.use("*", async (context, next) => {
    context.set("requestId", crypto.randomUUID());
    await next();
  });

  app.use("/api/v1/auth/*", async (context, next) => {
    context.header("Cache-Control", "no-store");
    await next();
  });

  app.use("/api/v1/users/*/reset-password", async (context, next) => {
    context.header("Cache-Control", "no-store");
    await next();
  });
  app.use("/api/v1/students/*/reset-password", async (context, next) => {
    context.header("Cache-Control", "no-store");
    await next();
  });
  app.use("/api/v1/trainers/*/reset-password", async (context, next) => {
    context.header("Cache-Control", "no-store");
    await next();
  });

  app.use("*", async (context, next) => {
    context.header("Content-Security-Policy", contentSecurityPolicy);
    context.header("Strict-Transport-Security", "max-age=31536000");
    context.header("X-Content-Type-Options", "nosniff");
    context.header("Referrer-Policy", "strict-origin-when-cross-origin");
    context.header(
      "Permissions-Policy",
      "accelerometer=(), autoplay=(), camera=(), display-capture=(), encrypted-media=(), geolocation=(), gyroscope=(), microphone=(), midi=(), payment=(), usb=()",
    );
    await next();
  });

  app.use("*", async (context, next) => {
    const pathname = new URL(context.req.url).pathname;
    const isApiPath = pathname === "/api" || pathname.startsWith("/api/");
    const isSafeMethod = ["GET", "HEAD", "OPTIONS"].includes(context.req.method);
    const origin = context.req.header("Origin");

    if (isApiPath && !isSafeMethod && origin !== context.env.APP_ORIGIN) {
      return errorResponse(context, "FORBIDDEN", "Origin is not allowed");
    }

    await next();
  });

  app.onError(handleApiError);
  app.use("/api/v1/*", sessionMiddleware);

  app.get("/api/v1/health", async (context) => {
    const result = await context.env.DB.prepare("SELECT 1 AS value").first<{ value: number }>();
    if (!result || result.value !== 1) {
      throw new Error("D1 health check failed");
    }

    return context.json({
      data: {
        status: "ok",
        env: context.env.APP_ENV,
        db: "ok",
      },
    });
  });

  if (includeTestRoutes) {
    app.post("/api/v1/__test/origin", (context) =>
      context.json({ data: { reached: true } }),
    );
  }

  registerAuthRoutes(app);
  registerMasterDataRoutes(app);
  registerAdmissionRoutes(app);
  registerAttendanceRoutes(app);
  registerFeeRoutes(app);
  registerFileRoutes(app);
  registerNoteRoutes(app);
  registerExamRoutes(app);
  registerResultRoutes(app);
  registerGroundRoutes(app);
  registerDashboardRoutes(app);

  app.notFound((context) => {
    const pathname = new URL(context.req.url).pathname;
    if (pathname === "/api" || pathname.startsWith("/api/")) {
      return errorResponse(context, "NOT_FOUND", "API route not found");
    }

    return context.env.ASSETS.fetch(context.req.raw);
  });

  return app;
}

const apiApp = createApp();
const testApp = createApp(true);

const worker: ExportedHandler<WorkerBindings> = {
  fetch(request, env, executionContext) {
    const app = env.TEST_ROUTES === "true" ? testApp : apiApp;
    return app.fetch(request, env, executionContext);
  },
  scheduled(_controller, env, executionContext) {
    const now = new Date();
    executionContext.waitUntil(Promise.all([
      deleteExpiredSessions(env.DB, now),
      sweepR2Files(env.DB, env.FILES, now),
      finalizeOverdueAttempts(env.DB, now),
    ]));
  },
};

export default worker;

export async function deleteExpiredSessions(database: D1Database, now: Date): Promise<void> {
  const idleCutoff = new Date(now.getTime() - 8 * 60 * 60 * 1000).toISOString();
  await database
    .prepare(
      `DELETE FROM sessions
       WHERE id IN (
         SELECT id FROM sessions
         WHERE expires_at <= ? OR last_seen_at <= ?
         ORDER BY expires_at
         LIMIT 200
       )`,
    )
    .bind(now.toISOString(), idleCutoff)
    .run();
}
