import { Router } from "express";
import { z } from "zod";
import { execute, newId, query, queryOne, withTransaction } from "../config/db";
import { AppError } from "../utils/AppError";
import { asyncHandler } from "../utils/asyncHandler";
import { sendSuccess } from "../utils/apiResponse";
import { hashPassword } from "../utils/crypto";
import { authenticate, requirePermissions } from "../middleware/auth";
import { getRequiredTenantId, requireTenant } from "../middleware/tenant";
import { validate } from "../middleware/validate";
import { idParamSchema } from "../validators/common";
import { PERMISSIONS } from "../config/permissions";
import { logAudit } from "../services/audit.service";

export const staffRouter = Router();

staffRouter.use(authenticate, requireTenant);

const createStaffSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  email: z.string().trim().email().toLowerCase(),
  password: z.string().min(8).max(128),
  phone: z.string().trim().max(40).optional(),
  role: z.enum(["GYM_ADMIN", "TRAINER", "RECEPTIONIST"]),
});

const updateStaffSchema = z.object({
  fullName: z.string().trim().min(2).max(120).optional(),
  phone: z.string().trim().max(40).optional().nullable(),
  status: z.enum(["ACTIVE", "INACTIVE", "SUSPENDED"]).optional(),
  role: z.enum(["GYM_ADMIN", "TRAINER", "RECEPTIONIST"]).optional(),
});

staffRouter.get(
  "/",
  requirePermissions(PERMISSIONS.STAFF_READ),
  asyncHandler(async (req, res) => {
    const tenantId = getRequiredTenantId(req);
    const rows = await query<{
      id: string;
      full_name: string;
      email: string;
      phone: string | null;
      status: string;
      last_login_at: Date | null;
      created_at: Date;
      role_code: string;
      role_name: string;
    }>(
      `SELECT u.id, u.full_name, u.email, u.phone, u.status, u.last_login_at, u.created_at,
              r.code AS role_code, r.name AS role_name
       FROM users u
       INNER JOIN user_roles ur ON ur.user_id = u.id
       INNER JOIN roles r ON r.id = ur.role_id
       WHERE u.tenant_id = ?
         AND r.code IN ('GYM_OWNER', 'GYM_ADMIN', 'TRAINER', 'RECEPTIONIST')
       ORDER BY u.created_at DESC`,
      [tenantId]
    );

    const staffMap = new Map<
      string,
      {
        id: string;
        full_name: string;
        email: string;
        phone: string | null;
        status: string;
        last_login_at: Date | null;
        created_at: Date;
        user_roles: Array<{ role: { code: string; name: string } }>;
      }
    >();

    for (const r of rows) {
      if (!staffMap.has(r.id)) {
        staffMap.set(r.id, {
          id: r.id,
          full_name: r.full_name,
          email: r.email,
          phone: r.phone,
          status: r.status,
          last_login_at: r.last_login_at,
          created_at: r.created_at,
          user_roles: [],
        });
      }
      staffMap.get(r.id)!.user_roles.push({
        role: { code: r.role_code, name: r.role_name },
      });
    }

    return sendSuccess(res, Array.from(staffMap.values()));
  })
);

staffRouter.post(
  "/",
  requirePermissions(PERMISSIONS.STAFF_WRITE),
  validate({ body: createStaffSchema }),
  asyncHandler(async (req, res) => {
    const tenantId = getRequiredTenantId(req);
    const { fullName, email, password, phone, role } = req.body;

    const existing = await queryOne<{ id: string }>(
      "SELECT id FROM users WHERE email = ? LIMIT 1",
      [email]
    );
    if (existing) throw AppError.conflict("Email is already registered.");

    const roleRecord = await queryOne<{ id: string }>(
      "SELECT id FROM roles WHERE code = ? LIMIT 1",
      [role]
    );
    if (!roleRecord) throw AppError.badRequest("Invalid role.");

    const passwordHash = await hashPassword(password);
    const userId = newId();

    await withTransaction(async (conn) => {
      await execute(
        `INSERT INTO users (id, tenant_id, full_name, email, phone, password_hash, status)
         VALUES (?, ?, ?, ?, ?, ?, 'ACTIVE')`,
        [userId, tenantId, fullName, email, phone ?? null, passwordHash],
        conn
      );

      await execute(
        "INSERT INTO user_roles (user_id, role_id) VALUES (?, ?)",
        [userId, roleRecord.id],
        conn
      );

      if (role === "TRAINER") {
        await execute(
          `INSERT INTO trainers (id, tenant_id, user_id, full_name, email, phone, status)
           VALUES (?, ?, ?, ?, ?, ?, 'ACTIVE')`,
          [newId(), tenantId, userId, fullName, email, phone ?? null],
          conn
        );
      }
    });

    await logAudit({
      req,
      action: "STAFF_CREATED",
      entityType: "user",
      entityId: userId,
      metadata: { role },
    });

    return sendSuccess(
      res,
      {
        id: userId,
        full_name: fullName,
        email,
        phone: phone ?? null,
        status: "ACTIVE",
        role,
      },
      "Staff account created",
      201
    );
  })
);

staffRouter.put(
  "/:id",
  requirePermissions(PERMISSIONS.STAFF_WRITE),
  validate({ params: idParamSchema, body: updateStaffSchema }),
  asyncHandler(async (req, res) => {
    const tenantId = getRequiredTenantId(req);
    const id = req.params.id as string;

    const existing = await queryOne<{ id: string }>(
      "SELECT id FROM users WHERE id = ? AND tenant_id = ? LIMIT 1",
      [id, tenantId]
    );
    if (!existing) throw AppError.notFound("Staff member not found.");

    await withTransaction(async (conn) => {
      const sets: string[] = [];
      const params: Array<string | null> = [];
      if (req.body.fullName !== undefined) {
        sets.push("full_name = ?");
        params.push(req.body.fullName);
      }
      if (req.body.phone !== undefined) {
        sets.push("phone = ?");
        params.push(req.body.phone);
      }
      if (req.body.status !== undefined) {
        sets.push("status = ?");
        params.push(req.body.status);
      }

      if (sets.length > 0) {
        await execute(
          `UPDATE users SET ${sets.join(", ")} WHERE id = ? AND tenant_id = ?`,
          [...params, id, tenantId],
          conn
        );
      }

      if (req.body.role) {
        const roleRecord = await queryOne<{ id: string }>(
          "SELECT id FROM roles WHERE code = ? LIMIT 1",
          [req.body.role],
          conn
        );
        if (roleRecord) {
          await execute("DELETE FROM user_roles WHERE user_id = ?", [id], conn);
          await execute(
            "INSERT INTO user_roles (user_id, role_id) VALUES (?, ?)",
            [id, roleRecord.id],
            conn
          );
        }
      }
    });

    const updated = await queryOne(
      "SELECT id, full_name, email, phone, status FROM users WHERE id = ? LIMIT 1",
      [id]
    );

    await logAudit({
      req,
      action: "STAFF_UPDATED",
      entityType: "user",
      entityId: id,
    });

    return sendSuccess(res, updated, "Staff updated");
  })
);
