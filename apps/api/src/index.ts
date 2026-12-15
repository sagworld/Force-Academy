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
import { registerSelectionRoutes } from "./selections/routes.js";
import { registerAcademyConnectorRoutes } from "./connectors/routes.js";
import { registerPrimeRoutes } from "./prime/routes.js";
import { writeRequestLog } from "./logging.js";

const MAX_JSON_BODY_BYTES = 1024 * 1024;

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

async function enforceJsonBodyLimit(
  context: Parameters<import("hono").MiddlewareHandler<AppEnvironment>>[0],
  next: Parameters<import("hono").MiddlewareHandler<AppEnvironment>>[1],
) {
  const contentType = context.req.header("Content-Type")?.split(";", 1)[0].trim().toLowerCase();
  if (
    !contentType ||
    (contentType !== "application/json" && !contentType.endsWith("+json")) ||
    !context.req.raw.body
  ) {
    return next();
  }

  const contentLength = Number(context.req.header("Content-Length"));
  const originalRequest = context.req.raw;
  const reader = originalRequest.body?.getReader();
  if (!reader) return next();
  let bytesRead = 0;
  let tooLarge = Number.isFinite(contentLength) && contentLength > MAX_JSON_BODY_BYTES;
  const chunks: Uint8Array[] = [];
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      bytesRead += value.byteLength;
      if (bytesRead > MAX_JSON_BODY_BYTES) {
        tooLarge = true;
      }
      if (!tooLarge) chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  if (tooLarge) {
    return errorResponse(context, "PAYLOAD_TOO_LARGE", "JSON request body exceeds 1 MB");
  }

  const body = new Uint8Array(bytesRead);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }
  context.req.raw = new Request(originalRequest.url, {
    method: originalRequest.method,
    headers: originalRequest.headers,
    body,
  });

  return next();
}

export function createApp(includeTestRoutes = false) {
  const app = new Hono<AppEnvironment>();

  app.use("*", async (context, next) => {
    context.set("requestId", crypto.randomUUID());
    await next();
  });

  app.use("*", async (context, next) => {
    const startedAt = performance.now();
    try {
      await next();
    } finally {
      const requestId = context.get("requestId");
      writeRequestLog(
        {
          requestId,
          method: context.req.method,
          path: new URL(context.req.url).pathname,
          status: context.res.status,
          duration: Math.max(0, Math.round(performance.now() - startedAt)),
          userId: context.get("user")?.id ?? null,
        },
        context.error instanceof Error ? context.error : undefined,
      );
    }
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

    const connectorRequest = pathname.startsWith("/api/v1/connector/") && !origin;
    if (isApiPath && !isSafeMethod && origin !== context.env.APP_ORIGIN && !connectorRequest) {
      return errorResponse(context, "FORBIDDEN", "Origin is not allowed");
    }

    await next();
  });

  app.use("*", enforceJsonBodyLimit);

  app.onError(handleApiError);
  app.use("/api/v1/*", sessionMiddleware);
  app.use("/api/v1/*", async (context, next) => {
    const pathname = new URL(context.req.url).pathname;
    const mode = context.env.APP_MODE ?? "academy";
    const user = context.get("user");
    const publicSharedPath = [
      "/api/v1/health",
      "/api/v1/public/branding",
      "/api/v1/auth/login",
      "/api/v1/auth/logout",
    ].includes(pathname);

    if (publicSharedPath) return next();
    if (pathname === "/api/v1/auth/me" || pathname === "/api/v1/auth/change-password") {
      if (!user) return next();
      const portalMatches = mode === "prime"
        ? user.role === "prime"
        : user.role !== "prime";
      return portalMatches
        ? next()
        : errorResponse(context, "NOT_FOUND", "API route not found");
    }
    if (pathname.startsWith("/api/v1/connector/")) {
      return mode === "academy"
        ? next()
        : errorResponse(context, "NOT_FOUND", "API route not found");
    }
    if (pathname.startsWith("/api/v1/prime/")) {
      return mode === "prime" && user?.role === "prime"
        ? next()
        : errorResponse(context, "NOT_FOUND", "API route not found");
    }
    if (mode === "prime" || user?.role === "prime") {
      return errorResponse(context, "NOT_FOUND", "API route not found");
    }
    return next();
  });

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
    app.get("/api/v1/__test/error", () => {
      throw new Error("test-only internal failure");
    });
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
  registerSelectionRoutes(app);
  registerAcademyConnectorRoutes(app);
  registerPrimeRoutes(app);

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
    if (env.APP_MODE === "prime") {
      const url = new URL(request.url);
      if (url.pathname === "/prime-api" || url.pathname.startsWith("/prime-api/")) {
        url.pathname = url.pathname.slice("/prime-api".length) || "/";
        return app.fetch(new Request(url.toString(), request), env, executionContext);
      }
    }
    return app.fetch(request, env, executionContext);
  },
  scheduled(_controller, env, executionContext) {
    const now = new Date();
    executionContext.waitUntil(Promise.all([
      deleteExpiredSessions(env.DB, now),
      deleteExpiredRateLimits(env.DB, now),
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

export async function deleteExpiredRateLimits(database: D1Database, now: Date): Promise<void> {
  const cutoff = now.getTime() - 24 * 60 * 60 * 1000;
  await database
    .prepare(
      `DELETE FROM rate_limits
       WHERE key IN (
         SELECT key FROM rate_limits
         WHERE window_start <= ?
         ORDER BY window_start
         LIMIT 200
       )`,
    )
    .bind(cutoff)
    .run();
}
