import { Router } from "express";
import { z } from "zod";
import {
  execute,
  newId,
  parseJson,
  query,
  queryOne,
  toBool,
  toSqlDate,
  withTransaction,
} from "../config/db";
import { AppError } from "../utils/AppError";
import { asyncHandler } from "../utils/asyncHandler";
import { sendSuccess } from "../utils/apiResponse";
import { authenticate, requirePermissions } from "../middleware/auth";
import { getRequiredTenantId, requireTenant } from "../middleware/tenant";
import { validate } from "../middleware/validate";
import { idParamSchema, uuidSchema } from "../validators/common";
import { PERMISSIONS } from "../config/permissions";
import { logAudit } from "../services/audit.service";

export const membershipPlansRouter = Router();
membershipPlansRouter.use(authenticate, requireTenant);

const planSchema = z.object({
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().max(500).optional().nullable(),
  duration_days: z.coerce.number().int().min(1).max(3650),
  price: z.coerce.number().min(0),
  currency: z.string().trim().max(10).optional(),
  features: z.array(z.string().trim().min(1)).optional().nullable(),
  is_active: z.boolean().optional(),
});

const assignMembershipSchema = z.object({
  member_id: uuidSchema,
  plan_id: uuidSchema,
  start_date: z.string().optional(),
  price_paid: z.coerce.number().min(0).optional(),
  record_payment: z.boolean().optional(),
  payment_method: z
    .enum(["CASH", "CARD", "BANK_TRANSFER", "UPI", "ONLINE", "OTHER"])
    .optional(),
  notes: z.string().max(500).optional(),
});

// ─── Membership Plans ────────────────────────────────────────────────────────

membershipPlansRouter.get(
  "/",
  requirePermissions(PERMISSIONS.MEMBERSHIPS_READ),
  asyncHandler(async (req, res) => {
    const tenantId = getRequiredTenantId(req);
    const rows = await query<Record<string, unknown>>(
      `SELECT p.*,
              (SELECT COUNT(*) FROM member_memberships mm
               WHERE mm.plan_id = p.id AND mm.status = 'ACTIVE') AS active_count
       FROM membership_plans p
       WHERE p.tenant_id = ?
       ORDER BY p.price ASC`,
      [tenantId]
    );

    return sendSuccess(
      res,
      rows.map((p) => ({
        ...p,
        active_count: undefined,
        is_active: toBool(p.is_active),
        features: parseJson<string[] | null>(p.features, null),
        _count: { member_memberships: Number(p.active_count || 0) },
      }))
    );
  })
);

membershipPlansRouter.post(
  "/",
  requirePermissions(PERMISSIONS.MEMBERSHIPS_WRITE),
  validate({ body: planSchema }),
  asyncHandler(async (req, res) => {
    const tenantId = getRequiredTenantId(req);
    const id = newId();

    await execute(
      `INSERT INTO membership_plans
        (id, tenant_id, name, description, duration_days, price, currency, features, is_active)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        tenantId,
        req.body.name,
        req.body.description ?? null,
        req.body.duration_days,
        req.body.price,
        req.body.currency ?? "USD",
        req.body.features ? JSON.stringify(req.body.features) : null,
        req.body.is_active === false ? 0 : 1,
      ]
    );

    const plan = await queryOne<Record<string, unknown>>(
      "SELECT * FROM membership_plans WHERE id = ? LIMIT 1",
      [id]
    );

    await logAudit({
      req,
      action: "MEMBERSHIP_PLAN_CREATED",
      entityType: "membership_plan",
      entityId: id,
    });

    return sendSuccess(
      res,
      plan
        ? {
            ...plan,
            is_active: toBool(plan.is_active),
            features: parseJson(plan.features, null),
          }
        : null,
      "Membership plan created",
      201
    );
  })
);

membershipPlansRouter.put(
  "/:id",
  requirePermissions(PERMISSIONS.MEMBERSHIPS_WRITE),
  validate({ params: idParamSchema, body: planSchema.partial() }),
  asyncHandler(async (req, res) => {
    const tenantId = getRequiredTenantId(req);
    const id = req.params.id as string;

    const existing = await queryOne<{ id: string }>(
      "SELECT id FROM membership_plans WHERE id = ? AND tenant_id = ? LIMIT 1",
      [id, tenantId]
    );
    if (!existing) throw AppError.notFound("Membership plan not found.");

    const sets: string[] = [];
    const params: Array<string | number | null> = [];
    if (req.body.name !== undefined) {
      sets.push("name = ?");
      params.push(req.body.name);
    }
    if (req.body.description !== undefined) {
      sets.push("description = ?");
      params.push(req.body.description);
    }
    if (req.body.duration_days !== undefined) {
      sets.push("duration_days = ?");
      params.push(req.body.duration_days);
    }
    if (req.body.price !== undefined) {
      sets.push("price = ?");
      params.push(req.body.price);
    }
    if (req.body.currency !== undefined) {
      sets.push("currency = ?");
      params.push(req.body.currency);
    }
    if (req.body.features !== undefined) {
      sets.push("features = ?");
      params.push(req.body.features ? JSON.stringify(req.body.features) : null);
    }
    if (req.body.is_active !== undefined) {
      sets.push("is_active = ?");
      params.push(req.body.is_active ? 1 : 0);
    }

    if (sets.length > 0) {
      await execute(
        `UPDATE membership_plans SET ${sets.join(", ")} WHERE id = ? AND tenant_id = ?`,
        [...params, id, tenantId]
      );
    }

    const updated = await queryOne<Record<string, unknown>>(
      "SELECT * FROM membership_plans WHERE id = ? LIMIT 1",
      [id]
    );

    return sendSuccess(
      res,
      updated
        ? {
            ...updated,
            is_active: toBool(updated.is_active),
            features: parseJson(updated.features, null),
          }
        : null,
      "Membership plan updated"
    );
  })
);

membershipPlansRouter.delete(
  "/:id",
  requirePermissions(PERMISSIONS.MEMBERSHIPS_DELETE),
  validate({ params: idParamSchema }),
  asyncHandler(async (req, res) => {
    const tenantId = getRequiredTenantId(req);
    const id = req.params.id as string;

    const existing = await queryOne<{ id: string; usage_count: number }>(
      `SELECT p.id,
              (SELECT COUNT(*) FROM member_memberships mm WHERE mm.plan_id = p.id) AS usage_count
       FROM membership_plans p
       WHERE p.id = ? AND p.tenant_id = ?
       LIMIT 1`,
      [id, tenantId]
    );
    if (!existing) throw AppError.notFound("Membership plan not found.");

    if (Number(existing.usage_count) > 0) {
      throw AppError.conflict(
        "Cannot delete a plan that has assigned memberships. Deactivate it instead."
      );
    }

    await execute(
      "DELETE FROM membership_plans WHERE id = ? AND tenant_id = ?",
      [id, tenantId]
    );
    return sendSuccess(res, null, "Membership plan deleted");
  })
);

// ─── Member Memberships (Assignments & Renewals) ─────────────────────────────

export const memberMembershipsRouter = Router();
memberMembershipsRouter.use(authenticate, requireTenant);

memberMembershipsRouter.get(
  "/",
  requirePermissions(PERMISSIONS.MEMBERSHIPS_READ),
  asyncHandler(async (req, res) => {
    const tenantId = getRequiredTenantId(req);
    const status =
      typeof req.query.status === "string" ? req.query.status.trim() : "";
    const memberId =
      typeof req.query.memberId === "string" ? req.query.memberId.trim() : "";

    const conditions = ["mm.tenant_id = ?"];
    const params: string[] = [tenantId];

    if (
      status &&
      ["PENDING", "ACTIVE", "EXPIRED", "CANCELLED"].includes(status)
    ) {
      conditions.push("mm.status = ?");
      params.push(status);
    }
    if (memberId) {
      conditions.push("mm.member_id = ?");
      params.push(memberId);
    }

    const rows = await query<Record<string, unknown>>(
      `SELECT mm.*,
              m.id AS m_id, m.full_name AS m_name, m.email AS m_email, m.member_code AS m_code,
              p.id AS p_id, p.name AS p_name, p.duration_days AS p_days, p.price AS p_price
       FROM member_memberships mm
       INNER JOIN members m ON m.id = mm.member_id
       INNER JOIN membership_plans p ON p.id = mm.plan_id
       WHERE ${conditions.join(" AND ")}
       ORDER BY mm.created_at DESC`,
      params
    );

    return sendSuccess(
      res,
      rows.map((r) => ({
        id: r.id,
        tenant_id: r.tenant_id,
        member_id: r.member_id,
        plan_id: r.plan_id,
        start_date: r.start_date,
        end_date: r.end_date,
        price_paid: r.price_paid,
        status: r.status,
        notes: r.notes,
        created_at: r.created_at,
        member: {
          id: r.m_id,
          full_name: r.m_name,
          email: r.m_email,
          member_code: r.m_code,
        },
        plan: {
          id: r.p_id,
          name: r.p_name,
          duration_days: r.p_days,
          price: r.p_price,
        },
      }))
    );
  })
);

memberMembershipsRouter.post(
  "/assign",
  requirePermissions(PERMISSIONS.MEMBERSHIPS_WRITE),
  validate({ body: assignMembershipSchema }),
  asyncHandler(async (req, res) => {
    const tenantId = getRequiredTenantId(req);
    const {
      member_id,
      plan_id,
      start_date,
      price_paid,
      record_payment,
      payment_method,
      notes,
    } = req.body;

    const [member, plan] = await Promise.all([
      queryOne<Record<string, unknown>>(
        "SELECT * FROM members WHERE id = ? AND tenant_id = ? LIMIT 1",
        [member_id, tenantId]
      ),
      queryOne<{
        id: string;
        name: string;
        duration_days: number;
        price: string;
        currency: string;
      }>(
        "SELECT * FROM membership_plans WHERE id = ? AND tenant_id = ? LIMIT 1",
        [plan_id, tenantId]
      ),
    ]);
    if (!member) throw AppError.notFound("Member not found in this gym.");
    if (!plan) {
      throw AppError.notFound("Membership plan not found in this gym.");
    }

    const startDate = start_date ? new Date(start_date) : new Date();
    const endDate = new Date(startDate);
    endDate.setDate(endDate.getDate() + plan.duration_days);
    const amount = price_paid !== undefined ? price_paid : Number(plan.price);
    const membershipId = newId();

    await withTransaction(async (conn) => {
      await execute(
        `INSERT INTO member_memberships
          (id, tenant_id, member_id, plan_id, start_date, end_date, price_paid, status, notes)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'ACTIVE', ?)`,
        [
          membershipId,
          tenantId,
          member_id,
          plan_id,
          toSqlDate(startDate),
          toSqlDate(endDate),
          amount,
          notes ?? null,
        ],
        conn
      );

      if (record_payment !== false) {
        const paymentId = newId();
        await execute(
          `INSERT INTO payments
            (id, tenant_id, member_id, membership_id, amount, currency, method, status, gateway_provider, description, paid_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, 'COMPLETED', 'manual', ?, ?)`,
          [
            paymentId,
            tenantId,
            member_id,
            membershipId,
            amount,
            plan.currency,
            payment_method ?? "CASH",
            `${plan.name} membership`,
            new Date(),
          ],
          conn
        );

        const invCount = await queryOne<{ total: number }>(
          "SELECT COUNT(*) AS total FROM invoices WHERE tenant_id = ?",
          [tenantId],
          conn
        );
        const invoiceNumber = `INV-${new Date().getFullYear()}-${String(
          Number(invCount?.total || 0) + 1
        ).padStart(5, "0")}`;

        await execute(
          `INSERT INTO invoices
            (id, tenant_id, member_id, payment_id, invoice_number, subtotal, tax_amount, total_amount, currency, status, line_items)
           VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?, 'PAID', ?)`,
          [
            newId(),
            tenantId,
            member_id,
            paymentId,
            invoiceNumber,
            amount,
            amount,
            plan.currency,
            JSON.stringify([
              { label: `${plan.name} (${plan.duration_days} days)`, qty: 1, amount },
            ]),
          ],
          conn
        );
      }
    });

    const membership = await queryOne(
      "SELECT * FROM member_memberships WHERE id = ? LIMIT 1",
      [membershipId]
    );

    await logAudit({
      req,
      action: "MEMBERSHIP_ASSIGNED",
      entityType: "member_membership",
      entityId: membershipId,
      metadata: { member_id, plan_id },
    });

    return sendSuccess(
      res,
      { ...membership, member, plan },
      "Membership assigned successfully",
      201
    );
  })
);

memberMembershipsRouter.post(
  "/:id/renew",
  requirePermissions(PERMISSIONS.MEMBERSHIPS_WRITE),
  validate({
    params: idParamSchema,
    body: z.object({
      payment_method: z
        .enum(["CASH", "CARD", "BANK_TRANSFER", "UPI", "ONLINE", "OTHER"])
        .optional(),
      notes: z.string().max(500).optional(),
    }),
  }),
  asyncHandler(async (req, res) => {
    const tenantId = getRequiredTenantId(req);
    const id = req.params.id as string;

    const existing = await queryOne<{
      id: string;
      member_id: string;
      plan_id: string;
      end_date: Date;
      plan_name: string;
      plan_days: number;
      plan_price: string;
      plan_currency: string;
    }>(
      `SELECT mm.id, mm.member_id, mm.plan_id, mm.end_date,
              p.name AS plan_name, p.duration_days AS plan_days,
              p.price AS plan_price, p.currency AS plan_currency
       FROM member_memberships mm
       INNER JOIN membership_plans p ON p.id = mm.plan_id
       WHERE mm.id = ? AND mm.tenant_id = ?
       LIMIT 1`,
      [id, tenantId]
    );
    if (!existing) throw AppError.notFound("Membership record not found.");

    const now = new Date();
    const existingEnd = new Date(existing.end_date);
    const baseStart = existingEnd > now ? existingEnd : now;
    const newEnd = new Date(baseStart);
    newEnd.setDate(newEnd.getDate() + existing.plan_days);
    const newMembershipId = newId();

    await withTransaction(async (conn) => {
      await execute(
        "UPDATE member_memberships SET status = 'EXPIRED' WHERE id = ? AND tenant_id = ?",
        [id, tenantId],
        conn
      );

      await execute(
        `INSERT INTO member_memberships
          (id, tenant_id, member_id, plan_id, start_date, end_date, price_paid, status, notes)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'ACTIVE', ?)`,
        [
          newMembershipId,
          tenantId,
          existing.member_id,
          existing.plan_id,
          toSqlDate(baseStart),
          toSqlDate(newEnd),
          existing.plan_price,
          req.body.notes ?? "Renewal",
        ],
        conn
      );

      const paymentId = newId();
      await execute(
        `INSERT INTO payments
          (id, tenant_id, member_id, membership_id, amount, currency, method, status, gateway_provider, description, paid_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'COMPLETED', 'manual', ?, ?)`,
        [
          paymentId,
          tenantId,
          existing.member_id,
          newMembershipId,
          existing.plan_price,
          existing.plan_currency,
          req.body.payment_method ?? "CASH",
          `${existing.plan_name} Renewal`,
          new Date(),
        ],
        conn
      );

      const invCount = await queryOne<{ total: number }>(
        "SELECT COUNT(*) AS total FROM invoices WHERE tenant_id = ?",
        [tenantId],
        conn
      );
      await execute(
        `INSERT INTO invoices
          (id, tenant_id, member_id, payment_id, invoice_number, subtotal, tax_amount, total_amount, currency, status, line_items)
         VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?, 'PAID', ?)`,
        [
          newId(),
          tenantId,
          existing.member_id,
          paymentId,
          `INV-${new Date().getFullYear()}-${String(
            Number(invCount?.total || 0) + 1
          ).padStart(5, "0")}`,
          existing.plan_price,
          existing.plan_price,
          existing.plan_currency,
          JSON.stringify([
            {
              label: `${existing.plan_name} Renewal`,
              qty: 1,
              amount: Number(existing.plan_price),
            },
          ]),
        ],
        conn
      );
    });

    const renewed = await queryOne(
      "SELECT * FROM member_memberships WHERE id = ? LIMIT 1",
      [newMembershipId]
    );

    await logAudit({
      req,
      action: "MEMBERSHIP_RENEWED",
      entityType: "member_membership",
      entityId: newMembershipId,
    });

    return sendSuccess(res, renewed, "Membership renewed successfully", 201);
  })
);

memberMembershipsRouter.patch(
  "/:id/status",
  requirePermissions(PERMISSIONS.MEMBERSHIPS_WRITE),
  validate({
    params: idParamSchema,
    body: z.object({ status: z.enum(["ACTIVE", "EXPIRED", "CANCELLED"]) }),
  }),
  asyncHandler(async (req, res) => {
    const tenantId = getRequiredTenantId(req);
    const id = req.params.id as string;

    const result = await execute(
      "UPDATE member_memberships SET status = ? WHERE id = ? AND tenant_id = ?",
      [req.body.status, id, tenantId]
    );
    if (result.affectedRows === 0) {
      throw AppError.notFound("Membership record not found.");
    }

    const updated = await queryOne(
      "SELECT * FROM member_memberships WHERE id = ? LIMIT 1",
      [id]
    );
    return sendSuccess(res, updated, "Membership status updated");
  })
);
