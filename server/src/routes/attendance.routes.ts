import { Router } from "express";
import { z } from "zod";
import { execute, newId, query, queryOne } from "../config/db";
import { AppError } from "../utils/AppError";
import { asyncHandler } from "../utils/asyncHandler";
import { sendSuccess } from "../utils/apiResponse";
import { authenticate, requirePermissions } from "../middleware/auth";
import { getRequiredTenantId, requireTenant } from "../middleware/tenant";
import { validate } from "../middleware/validate";
import { uuidSchema } from "../validators/common";
import { PERMISSIONS } from "../config/permissions";

export const attendanceRouter = Router();

attendanceRouter.use(authenticate, requireTenant);

attendanceRouter.get(
  "/",
  requirePermissions(PERMISSIONS.ATTENDANCE_READ),
  asyncHandler(async (req, res) => {
    const tenantId = getRequiredTenantId(req);
    const dateStr =
      typeof req.query.date === "string" ? req.query.date.trim() : "";
    const memberId =
      typeof req.query.memberId === "string" ? req.query.memberId.trim() : "";

    const conditions = ["a.tenant_id = ?"];
    const params: Array<string | Date> = [tenantId];

    if (memberId) {
      conditions.push("a.member_id = ?");
      params.push(memberId);
    }

    if (dateStr) {
      const start = new Date(`${dateStr}T00:00:00.000Z`);
      const end = new Date(`${dateStr}T23:59:59.999Z`);
      if (!Number.isNaN(start.getTime())) {
        conditions.push("a.check_in_at BETWEEN ? AND ?");
        params.push(start, end);
      }
    }

    const rows = await query<Record<string, unknown>>(
      `SELECT a.*,
              m.id AS m_id, m.full_name AS m_name, m.email AS m_email, m.member_code AS m_code,
              u.id AS u_id, u.full_name AS u_name
       FROM attendance a
       INNER JOIN members m ON m.id = a.member_id
       LEFT JOIN users u ON u.id = a.recorded_by
       WHERE ${conditions.join(" AND ")}
       ORDER BY a.check_in_at DESC
       LIMIT 200`,
      params
    );

    return sendSuccess(
      res,
      rows.map((r) => ({
        id: r.id,
        tenant_id: r.tenant_id,
        member_id: r.member_id,
        recorded_by: r.recorded_by,
        check_in_at: r.check_in_at,
        check_out_at: r.check_out_at,
        notes: r.notes,
        created_at: r.created_at,
        member: {
          id: r.m_id,
          full_name: r.m_name,
          email: r.m_email,
          member_code: r.m_code,
        },
        recorder: r.u_id ? { id: r.u_id, full_name: r.u_name } : null,
      }))
    );
  })
);

attendanceRouter.post(
  "/check-in",
  requirePermissions(PERMISSIONS.ATTENDANCE_WRITE),
  validate({
    body: z.object({
      member_id: uuidSchema,
      notes: z.string().max(300).optional(),
    }),
  }),
  asyncHandler(async (req, res) => {
    const tenantId = getRequiredTenantId(req);
    const { member_id, notes } = req.body;

    const member = await queryOne<{
      id: string;
      full_name: string;
      member_code: string | null;
      status: string;
    }>(
      "SELECT id, full_name, member_code, status FROM members WHERE id = ? AND tenant_id = ? LIMIT 1",
      [member_id, tenantId]
    );
    if (!member) throw AppError.notFound("Member not found in this gym.");
    if (member.status !== "ACTIVE") {
      throw AppError.badRequest(
        "Cannot check in an inactive or suspended member."
      );
    }

    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);

    const openCheckIn = await queryOne<{ id: string }>(
      `SELECT id FROM attendance
       WHERE tenant_id = ? AND member_id = ? AND check_in_at >= ? AND check_out_at IS NULL
       LIMIT 1`,
      [tenantId, member_id, startOfToday]
    );

    if (openCheckIn) {
      throw AppError.conflict(
        `${member.full_name} is already checked in today. Please check out first.`
      );
    }

    const id = newId();
    const checkInAt = new Date();
    await execute(
      `INSERT INTO attendance (id, tenant_id, member_id, recorded_by, check_in_at, notes)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [id, tenantId, member_id, req.user!.id, checkInAt, notes ?? null]
    );

    return sendSuccess(
      res,
      {
        id,
        tenant_id: tenantId,
        member_id,
        check_in_at: checkInAt,
        check_out_at: null,
        notes: notes ?? null,
        member: {
          id: member.id,
          full_name: member.full_name,
          member_code: member.member_code,
        },
      },
      "Checked in successfully",
      201
    );
  })
);

attendanceRouter.post(
  "/check-out",
  requirePermissions(PERMISSIONS.ATTENDANCE_WRITE),
  validate({
    body: z.object({
      attendance_id: uuidSchema.optional(),
      member_id: uuidSchema.optional(),
    }),
  }),
  asyncHandler(async (req, res) => {
    const tenantId = getRequiredTenantId(req);
    const { attendance_id, member_id } = req.body;

    if (!attendance_id && !member_id) {
      throw AppError.badRequest("Provide either attendance_id or member_id.");
    }

    const openRecord = attendance_id
      ? await queryOne<{
          id: string;
          member_id: string;
          check_in_at: Date;
          check_out_at: Date | null;
        }>(
          "SELECT id, member_id, check_in_at, check_out_at FROM attendance WHERE id = ? AND tenant_id = ? LIMIT 1",
          [attendance_id, tenantId]
        )
      : await queryOne<{
          id: string;
          member_id: string;
          check_in_at: Date;
          check_out_at: Date | null;
        }>(
          `SELECT id, member_id, check_in_at, check_out_at FROM attendance
           WHERE tenant_id = ? AND member_id = ? AND check_out_at IS NULL
           ORDER BY check_in_at DESC
           LIMIT 1`,
          [tenantId, member_id!]
        );

    if (!openRecord) {
      throw AppError.notFound("No active check-in record found.");
    }
    if (openRecord.check_out_at) {
      throw AppError.badRequest("Member is already checked out.");
    }

    const checkOutAt = new Date();
    await execute(
      "UPDATE attendance SET check_out_at = ? WHERE id = ? AND tenant_id = ?",
      [checkOutAt, openRecord.id, tenantId]
    );

    const member = await queryOne<{
      id: string;
      full_name: string;
      member_code: string | null;
    }>("SELECT id, full_name, member_code FROM members WHERE id = ? LIMIT 1", [
      openRecord.member_id,
    ]);

    return sendSuccess(
      res,
      {
        ...openRecord,
        check_out_at: checkOutAt,
        member,
      },
      "Checked out successfully"
    );
  })
);
