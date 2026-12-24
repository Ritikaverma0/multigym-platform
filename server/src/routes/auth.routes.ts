import { Router } from "express";
import { z } from "zod";
import { unlink } from "node:fs/promises";
import path from "node:path";
import { execute, newId, queryOne, withTransaction } from "../config/db";
import { env } from "../config/env";
import { AppError } from "../utils/AppError";
import { asyncHandler } from "../utils/asyncHandler";
import { sendSuccess } from "../utils/apiResponse";
import {
  generateRandomToken,
  hashPassword,
  hashToken,
  signAccessToken,
  verifyPassword,
} from "../utils/crypto";
import { validate } from "../middleware/validate";
import { authenticate } from "../middleware/auth";
import {
  changePasswordSchema,
  forgotPasswordSchema,
  loginSchema,
  registerGymSchema,
  registerMemberSchema,
  resetPasswordSchema,
} from "../validators/auth.validator";
import { logAudit } from "../services/audit.service";
import { getFullAuthUserById } from "../services/user.service";
import type { RoleCodeType } from "../config/permissions";
import { uploadImage } from "../middleware/upload";

export const authRouter = Router();

function getSessionExpiry(): Date {
  const expires = new Date();
  expires.setDate(expires.getDate() + 7);
  return expires;
}

async function createSessionAndToken(
  user: { id: string; email: string; tenantId: string | null },
  roles: RoleCodeType[],
  ip?: string,
  userAgent?: string
) {
  const jti = generateRandomToken(16);
  const expiresAt = getSessionExpiry();

  await execute(
    `INSERT INTO user_sessions (id, user_id, token_jti, expires_at, ip_address, user_agent)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [
      newId(),
      user.id,
      jti,
      expiresAt,
      ip ?? null,
      userAgent ? userAgent.slice(0, 500) : null,
    ]
  );

  const token = signAccessToken({
    sub: user.id,
    email: user.email,
    tenantId: user.tenantId,
    roles,
    jti,
  });

  return { token, expiresAt };
}

/**
 * POST /api/auth/login
 */
authRouter.post(
  "/login",
  validate({ body: loginSchema }),
  asyncHandler(async (req, res) => {
    const { email, password } = req.body;

    const userRow = await queryOne<{
      id: string;
      email: string;
      password_hash: string;
      tenant_id: string | null;
      status: string;
      tenant_status: string | null;
    }>(
      `SELECT u.id, u.email, u.password_hash, u.tenant_id, u.status, t.status AS tenant_status
       FROM users u
       LEFT JOIN tenants t ON t.id = u.tenant_id
       WHERE u.email = ?
       LIMIT 1`,
      [email]
    );

    if (!userRow) {
      throw AppError.unauthorized("Invalid email or password.");
    }

    const valid = await verifyPassword(password, userRow.password_hash);
    if (!valid) {
      throw AppError.unauthorized("Invalid email or password.");
    }

    if (userRow.status !== "ACTIVE") {
      throw AppError.forbidden("Your account is inactive or suspended.");
    }

    const fullUser = await getFullAuthUserById(userRow.id);
    if (!fullUser) {
      throw AppError.unauthorized("Invalid email or password.");
    }

    const isSuperAdmin = fullUser.roles.includes("SUPER_ADMIN");

    if (
      !isSuperAdmin &&
      userRow.tenant_status &&
      (userRow.tenant_status === "SUSPENDED" || userRow.tenant_status === "INACTIVE")
    ) {
      throw AppError.forbidden(
        "This gym is currently suspended. Please contact platform support."
      );
    }

    if (
      !isSuperAdmin &&
      req.resolvedTenant &&
      req.resolvedTenant.source === "host" &&
      userRow.tenant_id !== req.resolvedTenant.id
    ) {
      throw AppError.forbidden(
        "These credentials do not belong to this gym domain."
      );
    }

    await execute("UPDATE users SET last_login_at = ? WHERE id = ?", [
      new Date(),
      userRow.id,
    ]);

    const { token, expiresAt } = await createSessionAndToken(
      fullUser,
      fullUser.roles,
      req.ip,
      req.headers["user-agent"]
    );

    res.cookie("access_token", token, {
      httpOnly: true,
      secure: !env.isDev,
      sameSite: "lax",
      expires: expiresAt,
    });

    await logAudit({
      req,
      tenantId: userRow.tenant_id,
      userId: userRow.id,
      action: "AUTH_LOGIN",
      entityType: "user",
      entityId: userRow.id,
    });

    return sendSuccess(
      res,
      {
        token,
        expiresAt,
        user: fullUser,
      },
      "Login successful"
    );
  })
);

/**
 * POST /api/auth/register-gym
 */
authRouter.post(
  "/register-gym",
  validate({ body: registerGymSchema }),
  asyncHandler(async (req, res) => {
    const { gymName, slug, ownerName, email, password, phone, primaryColor } =
      req.body;

    const existingEmail = await queryOne<{ id: string }>(
      "SELECT id FROM users WHERE email = ? LIMIT 1",
      [email]
    );
    if (existingEmail) {
      throw AppError.conflict("An account with this email already exists.");
    }

    const existingSlug = await queryOne<{ id: string }>(
      "SELECT id FROM tenants WHERE slug = ? LIMIT 1",
      [slug]
    );
    if (existingSlug) {
      throw AppError.conflict("This gym subdomain/slug is already taken.");
    }

    const ownerRole = await queryOne<{ id: string }>(
      "SELECT id FROM roles WHERE code = 'GYM_OWNER' LIMIT 1"
    );
    if (!ownerRole) {
      throw AppError.badRequest(
        "System roles are not seeded yet. Please run database seed."
      );
    }

    const passwordHash = await hashPassword(password);
    const trialEnd = new Date();
    trialEnd.setDate(trialEnd.getDate() + 14);

    const tenantId = newId();
    const userId = newId();

    await withTransaction(async (conn) => {
      await execute(
        `INSERT INTO tenants (id, name, slug, status, contact_email, contact_phone)
         VALUES (?, ?, ?, 'TRIAL', ?, ?)`,
        [tenantId, gymName, slug, email, phone ?? null],
        conn
      );

      await execute(
        `INSERT INTO tenant_domains (id, tenant_id, domain, is_custom, is_primary, is_verified)
         VALUES (?, ?, ?, 0, 1, 1)`,
        [newId(), tenantId, `${slug}.${env.appBaseDomain}`],
        conn
      );

      await execute(
        `INSERT INTO tenant_branding
          (id, tenant_id, gym_name, primary_color, secondary_color, accent_color,
           background_color, surface_color, text_color, login_welcome_message,
           contact_email, phone_number)
         VALUES (?, ?, ?, ?, '#0f172a', ?, '#0b1120', '#111827', '#f8fafc', ?, ?, ?)`,
        [
          newId(),
          tenantId,
          gymName,
          primaryColor || "#2563eb",
          primaryColor || "#38bdf8",
          `Welcome to ${gymName}. Sign in to continue.`,
          email,
          phone ?? null,
        ],
        conn
      );

      await execute(
        `INSERT INTO platform_subscriptions
          (id, tenant_id, plan_name, monthly_price, billing_cycle, status, max_members, max_staff, current_period_start, current_period_end)
         VALUES (?, ?, 'Starter Trial', 49, 'MONTHLY', 'TRIAL', 100, 10, ?, ?)`,
        [newId(), tenantId, new Date(), trialEnd],
        conn
      );

      await execute(
        `INSERT INTO users (id, tenant_id, email, password_hash, full_name, phone, status)
         VALUES (?, ?, ?, ?, ?, ?, 'ACTIVE')`,
        [userId, tenantId, email, passwordHash, ownerName, phone ?? null],
        conn
      );

      await execute(
        "INSERT INTO user_roles (user_id, role_id) VALUES (?, ?)",
        [userId, ownerRole.id],
        conn
      );
    });

    const fullUser = await getFullAuthUserById(userId);
    if (!fullUser) {
      throw new AppError("Failed to load newly registered user", 500);
    }

    const { token, expiresAt } = await createSessionAndToken(
      fullUser,
      ["GYM_OWNER"],
      req.ip,
      req.headers["user-agent"]
    );

    res.cookie("access_token", token, {
      httpOnly: true,
      secure: !env.isDev,
      sameSite: "lax",
      expires: expiresAt,
    });

    await logAudit({
      req,
      tenantId,
      userId,
      action: "TENANT_REGISTERED",
      entityType: "tenant",
      entityId: tenantId,
      metadata: { slug, gymName },
    });

    return sendSuccess(
      res,
      {
        token,
        expiresAt,
        user: fullUser,
      },
      "Gym workspace created successfully",
      201
    );
  })
);

/**
 * POST /api/auth/register
 */
authRouter.post(
  "/register",
  validate({ body: registerMemberSchema }),
  asyncHandler(async (req, res) => {
    const { fullName, email, password, phone, tenantSlug } = req.body;

    let tenantId = req.resolvedTenant?.id;
    if (!tenantId && tenantSlug) {
      const tenant = await queryOne<{ id: string; status: string }>(
        "SELECT id, status FROM tenants WHERE slug = ? LIMIT 1",
        [tenantSlug]
      );
      if (
        !tenant ||
        tenant.status === "SUSPENDED" ||
        tenant.status === "INACTIVE"
      ) {
        throw AppError.notFound("Gym workspace not found or unavailable.");
      }
      tenantId = tenant.id;
    }

    if (!tenantId) {
      throw AppError.badRequest(
        "A valid gym domain or tenantSlug is required for member registration."
      );
    }

    const existing = await queryOne<{ id: string }>(
      "SELECT id FROM users WHERE email = ? LIMIT 1",
      [email]
    );
    if (existing) {
      throw AppError.conflict("An account with this email already exists.");
    }

    const memberRole = await queryOne<{ id: string }>(
      "SELECT id FROM roles WHERE code = 'MEMBER' LIMIT 1"
    );
    if (!memberRole) {
      throw AppError.badRequest("System roles are not seeded.");
    }

    const passwordHash = await hashPassword(password);
    const userId = newId();

    await withTransaction(async (conn) => {
      await execute(
        `INSERT INTO users (id, tenant_id, email, password_hash, full_name, phone, status)
         VALUES (?, ?, ?, ?, ?, ?, 'ACTIVE')`,
        [userId, tenantId!, email, passwordHash, fullName, phone ?? null],
        conn
      );

      await execute(
        "INSERT INTO user_roles (user_id, role_id) VALUES (?, ?)",
        [userId, memberRole.id],
        conn
      );

      await execute(
        `INSERT INTO members (id, tenant_id, user_id, full_name, email, phone, status)
         VALUES (?, ?, ?, ?, ?, ?, 'ACTIVE')`,
        [newId(), tenantId!, userId, fullName, email, phone ?? null],
        conn
      );
    });

    const fullUser = await getFullAuthUserById(userId);
    if (!fullUser) {
      throw new AppError("Failed to load registered member", 500);
    }

    const { token, expiresAt } = await createSessionAndToken(
      fullUser,
      ["MEMBER"],
      req.ip,
      req.headers["user-agent"]
    );

    return sendSuccess(
      res,
      {
        token,
        expiresAt,
        user: fullUser,
      },
      "Member registration successful",
      201
    );
  })
);

/**
 * POST /api/auth/logout
 */
authRouter.post(
  "/logout",
  authenticate,
  asyncHandler(async (req, res) => {
    if (req.user) {
      await execute(
        "UPDATE user_sessions SET revoked_at = ? WHERE token_jti = ? AND user_id = ?",
        [new Date(), req.user.jti, req.user.id]
      );
      await logAudit({
        req,
        action: "AUTH_LOGOUT",
        entityType: "user",
        entityId: req.user.id,
      });
    }
    res.clearCookie("access_token");
    return sendSuccess(res, null, "Logged out successfully");
  })
);

/**
 * GET /api/auth/me
 */
authRouter.get(
  "/me",
  authenticate,
  asyncHandler(async (req, res) => {
    const user = await getFullAuthUserById(req.user!.id);
    if (!user) throw AppError.unauthorized("User not found.");
    return sendSuccess(res, user);
  })
);

authRouter.put(
  "/account",
  authenticate,
  validate({
    body: z.object({
      fullName: z.string().trim().min(2).max(120),
      email: z.string().trim().email().toLowerCase(),
      phone: z.string().trim().max(40).optional().nullable(),
    }),
  }),
  asyncHandler(async (req, res) => {
    const userId = req.user!.id;
    const { fullName, email, phone } = req.body;
    const existing = await queryOne<{ id: string }>(
      "SELECT id FROM users WHERE email = ? AND id <> ? LIMIT 1",
      [email, userId]
    );
    if (existing) throw AppError.conflict("That email is already in use.");

    await withTransaction(async (conn) => {
      await execute(
        "UPDATE users SET full_name = ?, email = ?, phone = ? WHERE id = ?",
        [fullName, email, phone || null, userId],
        conn
      );
      await execute(
        "UPDATE members SET full_name = ?, email = ?, phone = ? WHERE user_id = ?",
        [fullName, email, phone || null, userId],
        conn
      );
      await execute(
        "UPDATE trainers SET full_name = ?, email = ?, phone = ? WHERE user_id = ?",
        [fullName, email, phone || null, userId],
        conn
      );
    });
    const user = await getFullAuthUserById(userId);
    if (!user) throw AppError.notFound("User not found.");
    await logAudit({
      req,
      action: "ACCOUNT_UPDATED",
      entityType: "user",
      entityId: userId,
    });
    return sendSuccess(res, user, "Account updated successfully.");
  })
);

authRouter.post(
  "/avatar",
  authenticate,
  uploadImage.single("file"),
  asyncHandler(async (req, res) => {
    if (!req.file) throw AppError.badRequest("Choose an image to upload.");
    if (!["image/png", "image/jpeg", "image/webp"].includes(req.file.mimetype)) {
      await unlink(req.file.path).catch(() => undefined);
      throw AppError.badRequest("Profile photos must be PNG, JPEG, or WebP images.");
    }
    const previous = await queryOne<{ avatar_url: string | null }>(
      "SELECT avatar_url FROM users WHERE id = ? LIMIT 1",
      [req.user!.id]
    );
    const avatarUrl = `/uploads/${req.file.filename}`;
    await execute("UPDATE users SET avatar_url = ? WHERE id = ?", [
      avatarUrl,
      req.user!.id,
    ]);
    if (previous?.avatar_url?.startsWith("/uploads/")) {
      await unlink(path.join(env.uploadDir, path.basename(previous.avatar_url))).catch(
        () => undefined
      );
    }
    const user = await getFullAuthUserById(req.user!.id);
    if (!user) throw AppError.notFound("User not found.");
    return sendSuccess(res, user, "Profile photo updated.");
  })
);

authRouter.delete(
  "/avatar",
  authenticate,
  asyncHandler(async (req, res) => {
    const current = await queryOne<{ avatar_url: string | null }>(
      "SELECT avatar_url FROM users WHERE id = ? LIMIT 1",
      [req.user!.id]
    );
    await execute("UPDATE users SET avatar_url = NULL WHERE id = ?", [
      req.user!.id,
    ]);
    if (current?.avatar_url?.startsWith("/uploads/")) {
      await unlink(path.join(env.uploadDir, path.basename(current.avatar_url))).catch(
        () => undefined
      );
    }
    const user = await getFullAuthUserById(req.user!.id);
    if (!user) throw AppError.notFound("User not found.");
    return sendSuccess(res, user, "Profile photo removed.");
  })
);

/**
 * POST /api/auth/forgot-password
 */
authRouter.post(
  "/forgot-password",
  validate({ body: forgotPasswordSchema }),
  asyncHandler(async (req, res) => {
    const { email } = req.body;
    const user = await queryOne<{ id: string; tenant_id: string | null }>(
      "SELECT id, tenant_id FROM users WHERE email = ? LIMIT 1",
      [email]
    );

    let devResetToken: string | undefined;
    if (user) {
      const rawToken = generateRandomToken(32);
      const tokenHash = hashToken(rawToken);
      const expiresAt = new Date(Date.now() + 60 * 60 * 1000);

      await execute(
        `INSERT INTO password_reset_tokens (id, user_id, token_hash, expires_at)
         VALUES (?, ?, ?, ?)`,
        [newId(), user.id, tokenHash, expiresAt]
      );

      if (env.isDev) {
        devResetToken = rawToken;
      }

      await logAudit({
        req,
        tenantId: user.tenant_id,
        userId: user.id,
        action: "AUTH_FORGOT_PASSWORD",
        entityType: "user",
        entityId: user.id,
      });
    }

    return sendSuccess(
      res,
      env.isDev && devResetToken ? { devResetToken } : null,
      "If an account exists for that email, a password reset link has been generated."
    );
  })
);

/**
 * POST /api/auth/reset-password
 */
authRouter.post(
  "/reset-password",
  validate({ body: resetPasswordSchema }),
  asyncHandler(async (req, res) => {
    const { token, password } = req.body;
    const tokenHash = hashToken(token);

    const record = await queryOne<{
      id: string;
      user_id: string;
      expires_at: Date;
      used_at: Date | null;
      tenant_id: string | null;
    }>(
      `SELECT prt.id, prt.user_id, prt.expires_at, prt.used_at, u.tenant_id
       FROM password_reset_tokens prt
       INNER JOIN users u ON u.id = prt.user_id
       WHERE prt.token_hash = ?
       LIMIT 1`,
      [tokenHash]
    );

    if (
      !record ||
      record.used_at ||
      new Date(record.expires_at) < new Date()
    ) {
      throw AppError.badRequest("Invalid or expired password reset token.");
    }

    const passwordHash = await hashPassword(password);

    await withTransaction(async (conn) => {
      await execute(
        "UPDATE users SET password_hash = ? WHERE id = ?",
        [passwordHash, record.user_id],
        conn
      );
      await execute(
        "UPDATE password_reset_tokens SET used_at = ? WHERE id = ?",
        [new Date(), record.id],
        conn
      );
      await execute(
        "UPDATE user_sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL",
        [new Date(), record.user_id],
        conn
      );
    });

    await logAudit({
      req,
      tenantId: record.tenant_id,
      userId: record.user_id,
      action: "AUTH_RESET_PASSWORD",
      entityType: "user",
      entityId: record.user_id,
    });

    return sendSuccess(
      res,
      null,
      "Password reset successfully. Please sign in."
    );
  })
);

/**
 * POST /api/auth/change-password
 */
authRouter.post(
  "/change-password",
  authenticate,
  validate({ body: changePasswordSchema }),
  asyncHandler(async (req, res) => {
    const { currentPassword, newPassword } = req.body;

    const user = await queryOne<{ id: string; password_hash: string }>(
      "SELECT id, password_hash FROM users WHERE id = ? LIMIT 1",
      [req.user!.id]
    );
    if (!user) throw AppError.notFound("User not found.");

    const valid = await verifyPassword(currentPassword, user.password_hash);
    if (!valid) {
      throw AppError.badRequest("Current password is incorrect.");
    }

    const passwordHash = await hashPassword(newPassword);
    await execute("UPDATE users SET password_hash = ? WHERE id = ?", [
      passwordHash,
      user.id,
    ]);

    await logAudit({
      req,
      action: "AUTH_CHANGE_PASSWORD",
      entityType: "user",
      entityId: user.id,
    });

    return sendSuccess(res, null, "Password updated successfully.");
  })
);
