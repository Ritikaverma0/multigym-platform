import { Router } from "express";
import { z } from "zod";
import {
  execute,
  newId,
  parseJson,
  query,
  queryOne,
  toSqlDate,
  withTransaction,
} from "../config/db";
import { AppError } from "../utils/AppError";
import { asyncHandler } from "../utils/asyncHandler";
import { sendSuccess } from "../utils/apiResponse";
import { buildPaginationMeta, parsePagination } from "../utils/pagination";
import { authenticate, requirePermissions } from "../middleware/auth";
import { getRequiredTenantId, requireTenant } from "../middleware/tenant";
import { validate } from "../middleware/validate";
import {
  idParamSchema,
  optionalUrlSchema,
  uuidSchema,
} from "../validators/common";
import { PERMISSIONS } from "../config/permissions";
import { logAudit } from "../services/audit.service";
import { hashPassword } from "../utils/crypto";

export const membersRouter = Router();

membersRouter.use(authenticate, requireTenant);

const createMemberSchema = z.object({
  full_name: z.string().trim().min(2).max(120),
  email: z.string().trim().email().toLowerCase(),
  phone: z.string().trim().max(40).optional().nullable(),
  date_of_birth: z.string().optional().nullable(),
  gender: z
    .enum(["MALE", "FEMALE", "OTHER", "PREFER_NOT_TO_SAY"])
    .optional()
    .nullable(),
  address: z.string().trim().max(400).optional().nullable(),
  emergency_contact: z.string().trim().max(200).optional().nullable(),
  photo_url: optionalUrlSchema,
  joining_date: z.string().optional(),
  status: z.enum(["ACTIVE", "INACTIVE", "SUSPENDED"]).optional(),
  assigned_trainer_id: uuidSchema.optional().nullable(),
  notes: z.string().max(1000).optional().nullable(),
  plan_id: uuidSchema.optional().nullable(),
  portal_password: z.string().min(8).max(128).optional(),
});

const updateMemberSchema = createMemberSchema.omit({ portal_password: true }).partial();

/**
 * GET /api/members
 */
membersRouter.get(
  "/",
  requirePermissions(PERMISSIONS.MEMBERS_READ),
  asyncHandler(async (req, res) => {
    const tenantId = getRequiredTenantId(req);
    const { page, limit, skip } = parsePagination(req.query);
    const search =
      typeof req.query.search === "string" ? req.query.search.trim() : "";
    const status =
      typeof req.query.status === "string" ? req.query.status.trim() : "";

    const conditions: string[] = ["m.tenant_id = ?"];
    const params: Array<string | number> = [tenantId];

    if (
      req.user!.roles.length === 1 &&
      req.user!.roles[0] === "TRAINER" &&
      req.user!.trainerId
    ) {
      conditions.push("m.assigned_trainer_id = ?");
      params.push(req.user!.trainerId);
    }

    if (status && ["ACTIVE", "INACTIVE", "SUSPENDED"].includes(status)) {
      conditions.push("m.status = ?");
      params.push(status);
    }

    if (search) {
      conditions.push(
        "(m.full_name LIKE ? OR m.email LIKE ? OR m.phone LIKE ? OR m.member_code LIKE ?)"
      );
      const like = `%${search}%`;
      params.push(like, like, like, like);
    }

    const whereSql = `WHERE ${conditions.join(" AND ")}`;

    const [totalRow, rows] = await Promise.all([
      queryOne<{ total: number }>(
        `SELECT COUNT(*) AS total FROM members m ${whereSql}`,
        params
      ),
      query<Record<string, unknown>>(
        `SELECT m.*,
                tr.id AS tr_id, tr.full_name AS tr_full_name
         FROM members m
         LEFT JOIN trainers tr ON tr.id = m.assigned_trainer_id
         ${whereSql}
         ORDER BY m.created_at DESC
         LIMIT ? OFFSET ?`,
        [...params, limit, skip]
      ),
    ]);

    const items = await Promise.all(
      rows.map(async (m) => {
        const latestMembership = await queryOne<Record<string, unknown>>(
          `SELECT mm.id, mm.start_date, mm.end_date, mm.price_paid, mm.status,
                  p.id AS plan_id, p.name AS plan_name, p.price AS plan_price
           FROM member_memberships mm
           INNER JOIN membership_plans p ON p.id = mm.plan_id
           WHERE mm.member_id = ? AND mm.tenant_id = ?
           ORDER BY mm.end_date DESC
           LIMIT 1`,
          [String(m.id), tenantId]
        );

        return {
          ...m,
          tr_id: undefined,
          tr_full_name: undefined,
          assigned_trainer: m.tr_id
            ? { id: m.tr_id, full_name: m.tr_full_name }
            : null,
          memberships: latestMembership
            ? [
                {
                  id: latestMembership.id,
                  start_date: latestMembership.start_date,
                  end_date: latestMembership.end_date,
                  price_paid: latestMembership.price_paid,
                  status: latestMembership.status,
                  plan: {
                    id: latestMembership.plan_id,
                    name: latestMembership.plan_name,
                    price: latestMembership.plan_price,
                  },
                },
              ]
            : [],
        };
      })
    );

    return sendSuccess(
      res,
      items,
      undefined,
      200,
      buildPaginationMeta(Number(totalRow?.total || 0), page, limit)
    );
  })
);

/**
 * GET /api/members/:id
 */
membersRouter.get(
  "/:id",
  requirePermissions(PERMISSIONS.MEMBERS_READ),
  validate({ params: idParamSchema }),
  asyncHandler(async (req, res) => {
    const tenantId = getRequiredTenantId(req);
    const id = req.params.id as string;

    const member = await queryOne<Record<string, unknown>>(
      `SELECT m.*,
              tr.id AS tr_id, tr.full_name AS tr_full_name, tr.email AS tr_email, tr.specialization AS tr_spec
       FROM members m
       LEFT JOIN trainers tr ON tr.id = m.assigned_trainer_id
       WHERE m.id = ? AND m.tenant_id = ?
       LIMIT 1`,
      [id, tenantId]
    );

    if (!member) throw AppError.notFound("Member not found.");

    const [
      membershipsRows,
      paymentRows,
      attendanceRows,
      assignmentRows,
      progressRows,
    ] = await Promise.all([
      query<Record<string, unknown>>(
        `SELECT mm.*, p.id AS p_id, p.name AS p_name, p.description AS p_desc,
                p.duration_days AS p_days, p.price AS p_price, p.currency AS p_currency, p.features AS p_features
         FROM member_memberships mm
         INNER JOIN membership_plans p ON p.id = mm.plan_id
         WHERE mm.member_id = ? AND mm.tenant_id = ?
         ORDER BY mm.created_at DESC`,
        [id, tenantId]
      ),
      query<Record<string, unknown>>(
        `SELECT p.*, i.id AS inv_id, i.invoice_number AS inv_number, i.status AS inv_status
         FROM payments p
         LEFT JOIN invoices i ON i.payment_id = p.id
         WHERE p.member_id = ? AND p.tenant_id = ?
         ORDER BY p.created_at DESC
         LIMIT 25`,
        [id, tenantId]
      ),
      query(
        `SELECT * FROM attendance
         WHERE member_id = ? AND tenant_id = ?
         ORDER BY check_in_at DESC
         LIMIT 30`,
        [id, tenantId]
      ),
      query<Record<string, unknown>>(
        `SELECT wa.*, wp.id AS wp_id, wp.name AS wp_name, wp.goal AS wp_goal, wp.difficulty AS wp_difficulty
         FROM workout_assignments wa
         INNER JOIN workout_plans wp ON wp.id = wa.workout_plan_id
         WHERE wa.member_id = ? AND wa.tenant_id = ?
         ORDER BY wa.created_at DESC`,
        [id, tenantId]
      ),
      query(
        `SELECT * FROM workout_progress
         WHERE member_id = ? AND tenant_id = ?
         ORDER BY completed_at DESC
         LIMIT 20`,
        [id, tenantId]
      ),
    ]);

    return sendSuccess(res, {
      ...member,
      tr_id: undefined,
      tr_full_name: undefined,
      tr_email: undefined,
      tr_spec: undefined,
      assigned_trainer: member.tr_id
        ? {
            id: member.tr_id,
            full_name: member.tr_full_name,
            email: member.tr_email,
            specialization: member.tr_spec,
          }
        : null,
      memberships: membershipsRows.map((ms) => ({
        id: ms.id,
        member_id: ms.member_id,
        plan_id: ms.plan_id,
        start_date: ms.start_date,
        end_date: ms.end_date,
        price_paid: ms.price_paid,
        status: ms.status,
        notes: ms.notes,
        created_at: ms.created_at,
        plan: {
          id: ms.p_id,
          name: ms.p_name,
          description: ms.p_desc,
          duration_days: ms.p_days,
          price: ms.p_price,
          currency: ms.p_currency,
          features: parseJson(ms.p_features, null),
        },
      })),
      payments: paymentRows.map((p) => ({
        ...p,
        inv_id: undefined,
        inv_number: undefined,
        inv_status: undefined,
        invoice: p.inv_id
          ? {
              id: p.inv_id,
              invoice_number: p.inv_number,
              status: p.inv_status,
            }
          : null,
      })),
      attendance: attendanceRows,
      workout_assignments: assignmentRows.map((wa) => ({
        id: wa.id,
        member_id: wa.member_id,
        workout_plan_id: wa.workout_plan_id,
        start_date: wa.start_date,
        end_date: wa.end_date,
        status: wa.status,
        notes: wa.notes,
        workout_plan: {
          id: wa.wp_id,
          name: wa.wp_name,
          goal: wa.wp_goal,
          difficulty: wa.wp_difficulty,
        },
      })),
      workout_progress: progressRows,
    });
  })
);

/**
 * POST /api/members
 */
membersRouter.post(
  "/",
  requirePermissions(PERMISSIONS.MEMBERS_WRITE),
  validate({ body: createMemberSchema }),
  asyncHandler(async (req, res) => {
    const tenantId = getRequiredTenantId(req);
    const data = req.body;

    if (data.assigned_trainer_id) {
      const trainer = await queryOne<{ id: string }>(
        "SELECT id FROM trainers WHERE id = ? AND tenant_id = ? LIMIT 1",
        [data.assigned_trainer_id, tenantId]
      );
      if (!trainer) {
        throw AppError.badRequest("Assigned trainer does not belong to this gym.");
      }
    }

    const existing = await queryOne<{ id: string }>(
      "SELECT id FROM members WHERE tenant_id = ? AND email = ? LIMIT 1",
      [tenantId, data.email]
    );
    if (existing) {
      throw AppError.conflict(
        "A member with this email already exists in your gym."
      );
    }

    let portalUserId: string | null = null;
    let portalRoleId: string | null = null;
    let portalPasswordHash: string | null = null;
    if (data.portal_password) {
      const existingUser = await queryOne<{ id: string }>(
        "SELECT id FROM users WHERE email = ? LIMIT 1",
        [data.email]
      );
      if (existingUser) {
        throw AppError.conflict(
          "This email already has an account. Use a different email to create portal access."
        );
      }
      const memberRole = await queryOne<{ id: string }>(
        "SELECT id FROM roles WHERE code = 'MEMBER' LIMIT 1"
      );
      if (!memberRole) throw AppError.badRequest("System roles are not seeded.");
      portalUserId = newId();
      portalRoleId = memberRole.id;
      portalPasswordHash = await hashPassword(data.portal_password);
    }

    const countRow = await queryOne<{ total: number }>(
      "SELECT COUNT(*) AS total FROM members WHERE tenant_id = ?",
      [tenantId]
    );
    const memberCode = `MEM-${String(Number(countRow?.total || 0) + 101)}`;
    const memberId = newId();

    await withTransaction(async (conn) => {
      if (portalUserId && portalRoleId && portalPasswordHash) {
        await execute(
          `INSERT INTO users (id, tenant_id, email, password_hash, full_name, phone, status)
           VALUES (?, ?, ?, ?, ?, ?, 'ACTIVE')`,
          [portalUserId, tenantId, data.email, portalPasswordHash, data.full_name, data.phone ?? null],
          conn
        );
        await execute(
          "INSERT INTO user_roles (user_id, role_id) VALUES (?, ?)",
          [portalUserId, portalRoleId],
          conn
        );
      }

      await execute(
        `INSERT INTO members
          (id, tenant_id, user_id, member_code, full_name, email, phone, date_of_birth, gender,
           address, emergency_contact, photo_url, joining_date, status, assigned_trainer_id, notes)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          memberId,
          tenantId,
          portalUserId,
          memberCode,
          data.full_name,
          data.email,
          data.phone ?? null,
          data.date_of_birth ? toSqlDate(data.date_of_birth) : null,
          data.gender ?? null,
          data.address ?? null,
          data.emergency_contact ?? null,
          data.photo_url || null,
          data.joining_date ? new Date(data.joining_date) : new Date(),
          data.status ?? "ACTIVE",
          data.assigned_trainer_id ?? null,
          data.notes ?? null,
        ],
        conn
      );

      if (data.plan_id) {
        const plan = await queryOne<{
          id: string;
          duration_days: number;
          price: string;
        }>(
          "SELECT id, duration_days, price FROM membership_plans WHERE id = ? AND tenant_id = ? AND is_active = 1 LIMIT 1",
          [data.plan_id, tenantId],
          conn
        );
        if (!plan) {
          throw AppError.badRequest("Selected membership plan not found.");
        }
        const startDate = new Date();
        const endDate = new Date(startDate);
        endDate.setDate(endDate.getDate() + plan.duration_days);

        await execute(
          `INSERT INTO member_memberships
            (id, tenant_id, member_id, plan_id, start_date, end_date, price_paid, status)
           VALUES (?, ?, ?, ?, ?, ?, ?, 'ACTIVE')`,
          [
            newId(),
            tenantId,
            memberId,
            plan.id,
            toSqlDate(startDate),
            toSqlDate(endDate),
            plan.price,
          ],
          conn
        );
      }
    });

    const member = await queryOne(
      "SELECT * FROM members WHERE id = ? AND tenant_id = ? LIMIT 1",
      [memberId, tenantId]
    );

    await logAudit({
      req,
      action: "MEMBER_CREATED",
      entityType: "member",
      entityId: memberId,
      metadata: { email: data.email },
    });

    return sendSuccess(res, member, "Member created successfully", 201);
  })
);

/**
 * PUT /api/members/:id
 */
membersRouter.put(
  "/:id",
  requirePermissions(PERMISSIONS.MEMBERS_WRITE),
  validate({ params: idParamSchema, body: updateMemberSchema }),
  asyncHandler(async (req, res) => {
    const tenantId = getRequiredTenantId(req);
    const id = req.params.id as string;
    const data = req.body;

    const existing = await queryOne<{ id: string }>(
      "SELECT id FROM members WHERE id = ? AND tenant_id = ? LIMIT 1",
      [id, tenantId]
    );
    if (!existing) throw AppError.notFound("Member not found.");

    if (data.assigned_trainer_id) {
      const trainer = await queryOne<{ id: string }>(
        "SELECT id FROM trainers WHERE id = ? AND tenant_id = ? LIMIT 1",
        [data.assigned_trainer_id, tenantId]
      );
      if (!trainer) {
        throw AppError.badRequest("Trainer does not belong to this gym.");
      }
    }

    const sets: string[] = [];
    const params: Array<string | null> = [];
    const directFields = [
      "full_name",
      "email",
      "phone",
      "gender",
      "address",
      "emergency_contact",
      "status",
      "assigned_trainer_id",
      "notes",
    ] as const;

    for (const key of directFields) {
      if (data[key] !== undefined) {
        sets.push(`${key} = ?`);
        params.push(data[key] ?? null);
      }
    }
    if (data.date_of_birth !== undefined) {
      sets.push("date_of_birth = ?");
      params.push(data.date_of_birth ? toSqlDate(data.date_of_birth) : null);
    }
    if (data.photo_url !== undefined) {
      sets.push("photo_url = ?");
      params.push(data.photo_url || null);
    }

    if (sets.length > 0) {
      await execute(
        `UPDATE members SET ${sets.join(", ")} WHERE id = ? AND tenant_id = ?`,
        [...params, id, tenantId]
      );
    }

    const updated = await queryOne(
      "SELECT * FROM members WHERE id = ? AND tenant_id = ? LIMIT 1",
      [id, tenantId]
    );

    await logAudit({
      req,
      action: "MEMBER_UPDATED",
      entityType: "member",
      entityId: id,
    });

    return sendSuccess(res, updated, "Member updated successfully");
  })
);

membersRouter.post(
  "/:id/portal-access",
  requirePermissions(PERMISSIONS.MEMBERS_WRITE),
  validate({
    params: idParamSchema,
    body: z.object({ password: z.string().min(8).max(128) }),
  }),
  asyncHandler(async (req, res) => {
    const tenantId = getRequiredTenantId(req);
    const memberId = req.params.id as string;
    const member = await queryOne<{
      id: string;
      user_id: string | null;
      email: string;
      full_name: string;
      phone: string | null;
      status: string;
    }>(
      "SELECT id, user_id, email, full_name, phone, status FROM members WHERE id = ? AND tenant_id = ? LIMIT 1",
      [memberId, tenantId]
    );
    if (!member) throw AppError.notFound("Member not found.");
    if (member.user_id) {
      throw AppError.conflict("This member already has portal access.");
    }
    if (member.status !== "ACTIVE") {
      throw AppError.badRequest("Activate this member before enabling portal access.");
    }

    const existingUser = await queryOne<{ id: string }>(
      "SELECT id FROM users WHERE email = ? LIMIT 1",
      [member.email]
    );
    if (existingUser) {
      throw AppError.conflict("This email already belongs to another account.");
    }
    const role = await queryOne<{ id: string }>(
      "SELECT id FROM roles WHERE code = 'MEMBER' LIMIT 1"
    );
    if (!role) throw AppError.badRequest("System roles are not seeded.");

    const userId = newId();
    const passwordHash = await hashPassword(req.body.password);
    await withTransaction(async (conn) => {
      await execute(
        `INSERT INTO users (id, tenant_id, email, password_hash, full_name, phone, status)
         VALUES (?, ?, ?, ?, ?, ?, 'ACTIVE')`,
        [userId, tenantId, member.email, passwordHash, member.full_name, member.phone],
        conn
      );
      await execute(
        "INSERT INTO user_roles (user_id, role_id) VALUES (?, ?)",
        [userId, role.id],
        conn
      );
      await execute(
        "UPDATE members SET user_id = ? WHERE id = ? AND tenant_id = ?",
        [userId, memberId, tenantId],
        conn
      );
    });

    await logAudit({
      req,
      action: "MEMBER_PORTAL_ENABLED",
      entityType: "member",
      entityId: memberId,
      metadata: { email: member.email },
    });
    return sendSuccess(res, { memberId, portalAccess: true }, "Member portal access enabled.", 201);
  })
);

/**
 * DELETE /api/members/:id
 */
membersRouter.delete(
  "/:id",
  requirePermissions(PERMISSIONS.MEMBERS_DELETE),
  validate({ params: idParamSchema }),
  asyncHandler(async (req, res) => {
    const tenantId = getRequiredTenantId(req);
    const id = req.params.id as string;

    const existing = await queryOne<{ id: string }>(
      "SELECT id FROM members WHERE id = ? AND tenant_id = ? LIMIT 1",
      [id, tenantId]
    );
    if (!existing) throw AppError.notFound("Member not found.");

    if (req.query.hard === "true") {
      await execute("DELETE FROM members WHERE id = ? AND tenant_id = ?", [
        id,
        tenantId,
      ]);
      await logAudit({
        req,
        action: "MEMBER_DELETED",
        entityType: "member",
        entityId: id,
      });
      return sendSuccess(res, null, "Member permanently deleted");
    }

    await execute(
      "UPDATE members SET status = 'INACTIVE' WHERE id = ? AND tenant_id = ?",
      [id, tenantId]
    );
    const deactivated = await queryOne(
      "SELECT * FROM members WHERE id = ? AND tenant_id = ? LIMIT 1",
      [id, tenantId]
    );

    await logAudit({
      req,
      action: "MEMBER_DEACTIVATED",
      entityType: "member",
      entityId: id,
    });

    return sendSuccess(res, deactivated, "Member deactivated");
  })
);
