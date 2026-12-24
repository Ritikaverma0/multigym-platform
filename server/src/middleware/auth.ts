import type { Request, Response, NextFunction } from "express";
import { query, queryOne } from "../config/db";
import { AppError } from "../utils/AppError";
import { verifyAccessToken } from "../utils/crypto";
import type { PermissionCode, RoleCodeType } from "../config/permissions";

function extractToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith("Bearer ")) {
    const token = authHeader.slice(7).trim();
    if (token) return token;
  }

  if (req.cookies && typeof req.cookies.access_token === "string") {
    return req.cookies.access_token;
  }

  return null;
}

export async function authenticate(
  req: Request,
  _res: Response,
  next: NextFunction
) {
  try {
    const token = extractToken(req);
    if (!token) {
      return next(AppError.unauthorized("Authentication token is missing."));
    }

    let payload;
    try {
      payload = verifyAccessToken(token);
    } catch {
      return next(AppError.unauthorized("Invalid or expired token."));
    }

    const session = await queryOne<{
      id: string;
      expires_at: Date;
      revoked_at: Date | null;
    }>(
      "SELECT id, expires_at, revoked_at FROM user_sessions WHERE token_jti = ? LIMIT 1",
      [payload.jti]
    );

    if (
      !session ||
      session.revoked_at ||
      new Date(session.expires_at) < new Date()
    ) {
      return next(AppError.unauthorized("Session has expired or been revoked."));
    }

    const user = await queryOne<{
      id: string;
      email: string;
      full_name: string;
      tenant_id: string | null;
      status: string;
      tenant_status: string | null;
      member_id: string | null;
      trainer_id: string | null;
    }>(
      `SELECT u.id, u.email, u.full_name, u.tenant_id, u.status,
              t.status AS tenant_status,
              m.id AS member_id,
              tr.id AS trainer_id
       FROM users u
       LEFT JOIN tenants t ON t.id = u.tenant_id
       LEFT JOIN members m ON m.user_id = u.id
       LEFT JOIN trainers tr ON tr.user_id = u.id
       WHERE u.id = ?
       LIMIT 1`,
      [payload.sub]
    );

    if (!user || user.status !== "ACTIVE") {
      return next(AppError.unauthorized("User account is inactive or missing."));
    }

    const roleRows = await query<{ code: string }>(
      `SELECT r.code
       FROM user_roles ur
       INNER JOIN roles r ON r.id = ur.role_id
       WHERE ur.user_id = ?`,
      [user.id]
    );
    const roles = roleRows.map((r) => r.code as RoleCodeType);
    const isSuperAdmin = roles.includes("SUPER_ADMIN");

    if (
      !isSuperAdmin &&
      user.tenant_status &&
      (user.tenant_status === "SUSPENDED" || user.tenant_status === "INACTIVE")
    ) {
      return next(
        AppError.forbidden(
          "This gym account is currently suspended or inactive. Contact platform support."
        )
      );
    }

    const permRows = await query<{ code: string }>(
      `SELECT DISTINCT p.code
       FROM user_roles ur
       INNER JOIN role_permissions rp ON rp.role_id = ur.role_id
       INNER JOIN permissions p ON p.id = rp.permission_id
       WHERE ur.user_id = ?`,
      [user.id]
    );

    req.user = {
      id: user.id,
      email: user.email,
      fullName: user.full_name,
      tenantId: user.tenant_id,
      roles,
      permissions: permRows.map((p) => p.code as PermissionCode),
      jti: payload.jti,
      memberId: user.member_id ?? null,
      trainerId: user.trainer_id ?? null,
    };

    next();
  } catch (err) {
    next(err);
  }
}

export function requireRoles(...allowedRoles: RoleCodeType[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) {
      return next(AppError.unauthorized());
    }
    const hasRole = req.user.roles.some((role) => allowedRoles.includes(role));
    if (!hasRole) {
      return next(
        AppError.forbidden(`Requires one of roles: ${allowedRoles.join(", ")}`)
      );
    }
    next();
  };
}

export function requirePermissions(...requiredPermissions: PermissionCode[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) {
      return next(AppError.unauthorized());
    }
    if (req.user.roles.includes("SUPER_ADMIN")) {
      return next();
    }
    const hasAll = requiredPermissions.every((perm) =>
      req.user!.permissions.includes(perm)
    );
    if (!hasAll) {
      return next(
        AppError.forbidden("Insufficient permissions for this action.")
      );
    }
    next();
  };
}
