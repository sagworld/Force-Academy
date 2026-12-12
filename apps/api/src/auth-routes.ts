import { z } from "zod";
import type { Context, Hono } from "hono";
import { hashPassword, verifyPassword } from "../../../shared/password.js";
import type { AppEnvironment } from "./bindings.js";
import { auditInsertStatement, writeAudit } from "./audit.js";
import {
  authenticatedUser,
  clearedSessionCookie,
  createSession,
  requireAuth,
  requireRole,
  scopeFor,
  sessionCookie,
} from "./auth.js";
import { ApiError, errorResponse } from "./errors.js";
import {
  activateFileStatement, assertAttachableFile, markFileDeletingStatement,
} from "./files/service.js";
import { resetUserPassword } from "./users.js";
import {
  enforceRateLimit,
  LOGIN_RATE_WINDOW_MS,
  loginRateLimitKey,
  USER_RATE_WINDOW_MS,
} from "./rate-limit.js";

const loginSchema = z
  .object({
    identifier: z.string().trim().min(1).max(64).toLowerCase(),
    password: z.string().min(8).max(128),
  })
  .strict();

const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(8).max(128),
    newPassword: z.string().min(8).max(128),
  })
  .strict()
  .refine((value) => value.currentPassword !== value.newPassword, {
    path: ["newPassword"],
    message: "New password must differ from the current password",
  });

const userIdSchema = z.string().trim().min(1).max(128);

const profileSettingsSchema = z
  .object({
    resultThresholds: z
      .object({
        excellent: z.number().int().min(0).max(100),
        good: z.number().int().min(0).max(100),
      })
      .strict()
      .refine((thresholds) => thresholds.excellent > thresholds.good, {
        message: "Excellent threshold must be greater than good threshold",
      }),
  })
  .strict();

const updateProfileSchema = z
  .object({
    name: z.string().trim().min(1).max(120),
    subtitle: z.string().trim().max(180),
    address: z.string().trim().max(500),
    phone: z.string().trim().max(40),
    email: z.string().trim().max(254).email(),
    instagramId: z.string().trim().max(120).optional(),
    logoFileId: z.string().trim().min(1).max(64).nullable().optional(),
    feeQrFileId: z.string().trim().min(1).max(64).nullable().optional(),
    settings: profileSettingsSchema.optional(),
  })
  .strict();

interface LoginRow {
  id: string;
  role: "admin" | "teacher" | "student";
  portal_type: "academy" | "prime";
  login_id: string;
  name: string;
  password_hash: string;
  must_change_password: number;
  status: "active" | "disabled";
  student_id: string | null;
  trainer_id: string | null;
  failed_attempts: number;
  locked_until: string | null;
}

interface AcademyProfileRow {
  id: number;
  name: string;
  subtitle: string;
  address: string;
  phone: string;
  email: string;
  instagram_id: string;
  academy_code: string;
  logo_file_id: string | null;
  fee_qr_file_id: string | null;
  settings: string;
}

async function parseBody<T extends z.ZodType>(
  context: Context<AppEnvironment>,
  schema: T,
): Promise<z.output<T>> {
  let value: unknown;
  try {
    value = await context.req.json();
  } catch (error) {
    if (error instanceof SyntaxError || error instanceof TypeError) {
      throw new ApiError("VALIDATION_ERROR", "Request body must be valid JSON");
    }
    throw error;
  }
  return schema.parse(value);
}

function requestIp(context: Context<AppEnvironment>) {
  return context.req.header("cf-connecting-ip") ?? null;
}

function credentialsFailure(context: Context<AppEnvironment>) {
  return errorResponse(
    context,
    "UNAUTHENTICATED",
    "Invalid credentials or account temporarily locked",
  );
}

function authenticatedUserData(user: ReturnType<typeof authenticatedUser>) {
  return {
    id: user.id,
    role: user.role,
    name: user.name,
    ...(user.studentId === null ? {} : { studentId: user.studentId }),
    ...(user.trainerId === null ? {} : { trainerId: user.trainerId }),
    mustChangePassword: user.mustChangePassword,
  };
}

function toAcademyProfile(row: AcademyProfileRow) {
  const parsedSettings = profileSettingsSchema.safeParse(JSON.parse(row.settings));
  if (!parsedSettings.success) {
    throw new Error("Academy profile settings are invalid");
  }
  return {
    id: row.id,
    name: row.name,
    subtitle: row.subtitle,
    address: row.address,
    phone: row.phone,
    email: row.email,
    instagramId: row.instagram_id,
    academyCode: row.academy_code,
    logoFileId: row.logo_file_id,
    feeQrFileId: row.fee_qr_file_id,
    settings: parsedSettings.data,
  };
}

const dummyPasswordHash =
  "pbkdf2$100000$AAAAAAAAAAAAAAAAAAAAAA==$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=";

export function registerAuthRoutes(app: Hono<AppEnvironment>): void {
  app.post("/api/v1/auth/login", async (context) => {
    const limited = await enforceRateLimit(
      context,
      await loginRateLimitKey(requestIp(context)),
      20,
      LOGIN_RATE_WINDOW_MS,
    );
    if (limited) return limited;
    const pepper = context.env.PEPPER;
    if (!pepper) throw new Error("PEPPER is required for password operations");
    const body = await parseBody(context, loginSchema);

    const user = await context.env.DB.prepare(
      `SELECT id, role, portal_type, login_id, name, password_hash, must_change_password, status,
              student_id, trainer_id, failed_attempts, locked_until
       FROM users WHERE login_id = ? LIMIT 1`,
    )
      .bind(body.identifier)
      .first<LoginRow>();

    const passwordMatches = await verifyPassword(
      body.password,
      user?.password_hash ?? dummyPasswordHash,
      pepper,
    );
    const now = new Date();
    const currentlyLocked =
      user?.locked_until !== null &&
      user?.locked_until !== undefined &&
      Date.parse(user.locked_until) > now.getTime();
    const eligible = user?.status === "active" && !currentlyLocked
      && user.portal_type === (context.env.APP_MODE ?? "academy");

    if (!user || !passwordMatches || !eligible) {
      if (user && user.status === "active" && !currentlyLocked) {
        const nowIso = now.toISOString();
        const lockUntil = new Date(now.getTime() + 15 * 60 * 1000).toISOString();
        await context.env.DB.batch([
          context.env.DB.prepare(
            `UPDATE users
             SET failed_attempts =
                   CASE WHEN locked_until IS NOT NULL AND locked_until <= ? THEN 1
                        ELSE failed_attempts + 1 END,
                 locked_until =
                   CASE WHEN (CASE WHEN locked_until IS NOT NULL AND locked_until <= ? THEN 1
                                  ELSE failed_attempts + 1 END) >= 5
                        THEN ? ELSE NULL END,
                 updated_at = ?
             WHERE id = ? AND status = 'active'
               AND (locked_until IS NULL OR locked_until <= ?)`,
          ).bind(nowIso, nowIso, lockUntil, nowIso, user.id, nowIso),
          auditInsertStatement(context.env.DB, {
            actorUserId: null,
            action: "login_failure",
            entity: "auth",
            entityId: null,
            details: { attempted_login_id: body.identifier },
            ip: requestIp(context),
            at: nowIso,
          }),
        ]);
      } else {
        await writeAudit(context.env.DB, {
          actorUserId: null,
          action: "login_failure",
          entity: "auth",
          entityId: null,
          details: { attempted_login_id: body.identifier },
          ip: requestIp(context),
          at: now.toISOString(),
        });
      }
      return credentialsFailure(context);
    }

    const nowIso = now.toISOString();
    const resetResult = await context.env.DB.prepare(
      `UPDATE users
       SET failed_attempts = 0, locked_until = NULL, updated_at = ?
       WHERE id = ? AND status = 'active'
         AND (locked_until IS NULL OR locked_until <= ?)`,
    )
      .bind(nowIso, user.id, nowIso)
      .run();
    if (resetResult.meta.changes !== 1) {
      await writeAudit(context.env.DB, {
        actorUserId: null,
        action: "login_failure",
        entity: "auth",
        entityId: null,
        details: { attempted_login_id: body.identifier },
        ip: requestIp(context),
        at: nowIso,
      });
      return credentialsFailure(context);
    }

    const { token } = await createSession(context.env.DB, user.id, now);
    await writeAudit(context.env.DB, {
      actorUserId: user.id,
      action: "login_success",
      entity: "auth",
      entityId: user.id,
      ip: requestIp(context),
      at: nowIso,
    });
    context.header("Set-Cookie", sessionCookie(token));
    const loggedInUser = authenticatedUserData({
      id: user.id,
      role: user.portal_type === "prime" ? "prime" : user.role,
      loginId: user.login_id,
      name: user.name,
      mustChangePassword: user.must_change_password === 1,
      status: user.status,
      studentId: user.student_id,
      trainerId: user.trainer_id,
    });
    return context.json({ data: { user: loggedInUser } });
  });

  app.post("/api/v1/auth/logout", requireAuth, async (context) => {
    const user = authenticatedUser(context);
    const sessionId = context.get("sessionId");
    if (!sessionId) throw new Error("Session ID is unavailable after requireAuth");
    const at = new Date().toISOString();
    await context.env.DB.batch([
      context.env.DB.prepare("DELETE FROM sessions WHERE id = ?").bind(sessionId),
      auditInsertStatement(context.env.DB, {
        actorUserId: user.id,
        action: "logout",
        entity: "session",
        entityId: sessionId,
        ip: requestIp(context),
        at,
      }),
    ]);
    context.header("Set-Cookie", clearedSessionCookie());
    return context.json({ data: { ok: true } });
  });

  app.get("/api/v1/auth/me", requireAuth, (context) => {
    return context.json({ data: authenticatedUserData(authenticatedUser(context)) });
  });

  app.post("/api/v1/auth/change-password", requireAuth, async (context) => {
    const user = authenticatedUser(context);
    const limited = await enforceRateLimit(
      context,
      `change-password:user:${user.id}`,
      10,
      USER_RATE_WINDOW_MS,
    );
    if (limited) return limited;
    const pepper = context.env.PEPPER;
    if (!pepper) throw new Error("PEPPER is required for password operations");
    const body = await parseBody(context, changePasswordSchema);
    const sessionId = context.get("sessionId");
    if (!sessionId) throw new Error("Session ID is unavailable after requireAuth");
    const stored = await context.env.DB.prepare("SELECT password_hash FROM users WHERE id = ?")
      .bind(user.id)
      .first<{ password_hash: string }>();
    if (!stored || !(await verifyPassword(body.currentPassword, stored.password_hash, pepper))) {
      return errorResponse(context, "UNAUTHENTICATED", "Current password is incorrect");
    }

    const passwordHash = await hashPassword(body.newPassword, pepper);
    const at = new Date().toISOString();
    await context.env.DB.batch([
      context.env.DB.prepare(
        `UPDATE users SET password_hash = ?, must_change_password = 0,
          failed_attempts = 0, locked_until = NULL, updated_at = ? WHERE id = ?`,
      ).bind(passwordHash, at, user.id),
      context.env.DB.prepare("DELETE FROM sessions WHERE user_id = ? AND id != ?").bind(
        user.id,
        sessionId,
      ),
      auditInsertStatement(context.env.DB, {
        actorUserId: user.id,
        action: "password_changed",
        entity: "user",
        entityId: user.id,
        ip: requestIp(context),
        at,
      }),
    ]);
    return context.json({ data: { ok: true } });
  });

  app.post(
    "/api/v1/users/:id/reset-password",
    requireRole("admin"),
    async (context) => {
      const actor = authenticatedUser(context);
      const userId = userIdSchema.parse(context.req.param("id"));
      const currentSessionId = context.get("sessionId");
      if (!currentSessionId) throw new Error("Session ID is unavailable after requireAuth");
      const pepper = context.env.PEPPER;
      if (!pepper) throw new Error("PEPPER is required for password operations");
      const target = await context.env.DB.prepare("SELECT id FROM users WHERE id = ?")
        .bind(userId)
        .first<{ id: string }>();
      if (!target) {
        return errorResponse(context, "NOT_FOUND", "User not found");
      }

      const temporaryPassword = await resetUserPassword(context.env.DB, {
        userId,
        actorUserId: actor.id,
        sessionIdToKeep: currentSessionId,
        pepper,
        auditEntity: "user",
        auditEntityId: userId,
        ip: requestIp(context),
      });
      return context.json({ data: { temporaryPassword } });
    },
  );

  app.get("/api/v1/public/branding", async (context) => {
    if (context.env.APP_MODE === "prime") {
      return context.json({ data: { name: "Prime Solutions", subtitle: "", instagramId: "", hasLogo: false } });
    }
    const profile = await context.env.DB.prepare(
      `SELECT name, subtitle, instagram_id AS instagramId, EXISTS (
         SELECT 1 FROM files
         WHERE files.id = academy_profile.logo_file_id
           AND files.status = 'active' AND files.purpose = 'logo'
       ) AS hasLogo
       FROM academy_profile WHERE id = 1`,
    ).first<{ name: string; subtitle: string; instagramId: string; hasLogo: number }>();
    if (!profile) throw new Error("Academy profile seed row is missing");
    return context.json({ data: { ...profile, hasLogo: profile.hasLogo === 1 } });
  });

  app.get("/api/v1/academy-profile", requireAuth, async (context) => {
    const profile = await context.env.DB.prepare(
      `SELECT id, name, subtitle, address, phone, email, instagram_id, academy_code,
              logo_file_id, fee_qr_file_id, settings
       FROM academy_profile WHERE id = 1`,
    ).first<AcademyProfileRow>();
    if (!profile) throw new Error("Academy profile seed row is missing");
    return context.json({ data: toAcademyProfile(profile) });
  });

  app.put("/api/v1/academy-profile", requireRole("admin"), async (context) => {
    const body = await parseBody(context, updateProfileSchema);
    const actor = authenticatedUser(context);
    const currentProfile = await context.env.DB.prepare(
      `SELECT id, settings, instagram_id AS instagramId, logo_file_id AS logoFileId, fee_qr_file_id AS feeQrFileId
       FROM academy_profile WHERE id = 1`,
    ).first<{
      id: number;
      settings: string;
      instagramId: string;
      logoFileId: string | null;
      feeQrFileId: string | null;
    }>();
    if (!currentProfile) throw new Error("Academy profile seed row is missing");
    const logoFile = body.logoFileId !== undefined && body.logoFileId !== currentProfile.logoFileId
      ? await assertAttachableFile(context.env.DB, body.logoFileId, "logo", actor)
      : null;
    const feeQrFile = body.feeQrFileId !== undefined && body.feeQrFileId !== currentProfile.feeQrFileId
      ? await assertAttachableFile(context.env.DB, body.feeQrFileId, "fee_qr", actor)
      : null;
    const instagramId = body.instagramId === undefined ? currentProfile.instagramId : body.instagramId;
    const logoFileId = body.logoFileId === undefined ? currentProfile.logoFileId : body.logoFileId;
    const feeQrFileId = body.feeQrFileId === undefined ? currentProfile.feeQrFileId : body.feeQrFileId;
    const at = new Date().toISOString();
    const statements = [
      context.env.DB.prepare(
        `UPDATE academy_profile
         SET name = ?, subtitle = ?, address = ?, phone = ?, email = ?, instagram_id = ?, settings = ?,
             logo_file_id = ?, fee_qr_file_id = ?, updated_at = ?
         WHERE id = 1`,
      ).bind(
        body.name,
        body.subtitle,
        body.address,
        body.phone,
        body.email,
        instagramId,
        body.settings ? JSON.stringify(body.settings) : currentProfile.settings,
        logoFileId,
        feeQrFileId,
        at,
      ),
    ];
    if (logoFile && logoFileId !== currentProfile.logoFileId) {
      statements.push(activateFileStatement(context.env.DB, logoFile, at));
    }
    if (feeQrFile && feeQrFileId !== currentProfile.feeQrFileId) {
      statements.push(activateFileStatement(context.env.DB, feeQrFile, at));
    }
    if (body.logoFileId !== undefined && currentProfile.logoFileId
      && logoFileId !== currentProfile.logoFileId) {
      statements.push(markFileDeletingStatement(context.env.DB, currentProfile.logoFileId, at));
    }
    if (body.feeQrFileId !== undefined && currentProfile.feeQrFileId
      && feeQrFileId !== currentProfile.feeQrFileId) {
      statements.push(markFileDeletingStatement(context.env.DB, currentProfile.feeQrFileId, at));
    }
    statements.push(auditInsertStatement(context.env.DB, {
      actorUserId: actor.id,
      action: "profile_updated",
      entity: "academy_profile",
      entityId: "1",
      details: { changed_fields: Object.keys(body) },
      ip: requestIp(context),
      at,
    }));
    await context.env.DB.batch(statements);
    return context.json({ data: { ok: true } });
  });
}

export { scopeFor };
