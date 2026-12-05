import { Hono } from "hono";
import type { AppEnvironment, WorkerBindings } from "./bindings.js";
import { errorResponse, handleApiError } from "./errors.js";
import { hashPassword } from "../../../shared/password.js";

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

  app.post("/api/v1/_bench/hash", async (context) => {
    if (context.env.ENABLE_BENCH !== "true") {
      return errorResponse(context, "NOT_FOUND", "API route not found");
    }
    if (!context.env.PEPPER) {
      return errorResponse(context, "INTERNAL", "An unexpected error occurred");
    }

    await hashPassword("veer-academy-benchmark-password", context.env.PEPPER);
    return context.json({ data: { ok: true } });
  });

  if (includeTestRoutes) {
    app.post("/api/v1/__test/origin", (context) =>
      context.json({ data: { reached: true } }),
    );
  }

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
};

export default worker;
