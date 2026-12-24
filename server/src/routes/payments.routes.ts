import { Router } from "express";
import { z } from "zod";
import {
  execute,
  newId,
  parseJson,
  query,
  queryOne,
  withTransaction,
} from "../config/db";
import { env } from "../config/env";
import { AppError } from "../utils/AppError";
import { asyncHandler } from "../utils/asyncHandler";
import { sendSuccess } from "../utils/apiResponse";
import { buildPaginationMeta, parsePagination } from "../utils/pagination";
import { authenticate, requirePermissions } from "../middleware/auth";
import { getRequiredTenantId, requireTenant } from "../middleware/tenant";
import { validate } from "../middleware/validate";
import { idParamSchema, uuidSchema } from "../validators/common";
import { PERMISSIONS } from "../config/permissions";
import { logAudit } from "../services/audit.service";

export const paymentsRouter = Router();

paymentsRouter.use(authenticate, requireTenant);

const createPaymentSchema = z.object({
  member_id: uuidSchema,
  membership_id: uuidSchema.optional().nullable(),
  amount: z.coerce.number().positive("Amount must be greater than 0"),
  currency: z.string().trim().max(10).optional(),
  method: z
    .enum(["CASH", "CARD", "BANK_TRANSFER", "UPI", "ONLINE", "OTHER"])
    .optional(),
  status: z.enum(["PENDING", "COMPLETED", "FAILED", "REFUNDED"]).optional(),
  reference: z.string().trim().max(120).optional().nullable(),
  description: z.string().trim().max(300).optional().nullable(),
  tax_amount: z.coerce.number().min(0).optional(),
  generate_invoice: z.boolean().optional(),
});

paymentsRouter.get(
  "/gateway-config",
  requirePermissions(PERMISSIONS.PAYMENTS_READ),
  asyncHandler(async (_req, res) => {
    return sendSuccess(res, {
      provider: env.paymentGatewayProvider,
      configured: Boolean(env.paymentGatewayKey && env.paymentGatewaySecret),
      mode:
        env.paymentGatewayProvider === "manual"
          ? "manual_recording"
          : "external",
    });
  })
);

paymentsRouter.get(
  "/",
  requirePermissions(PERMISSIONS.PAYMENTS_READ),
  asyncHandler(async (req, res) => {
    const tenantId = getRequiredTenantId(req);
    const { page, limit, skip } = parsePagination(req.query);
    const status =
      typeof req.query.status === "string" ? req.query.status.trim() : "";
    const memberId =
      typeof req.query.memberId === "string" ? req.query.memberId.trim() : "";

    const conditions: string[] = ["p.tenant_id = ?"];
    const params: Array<string | number> = [tenantId];

    if (
      status &&
      ["PENDING", "COMPLETED", "FAILED", "REFUNDED"].includes(status)
    ) {
      conditions.push("p.status = ?");
      params.push(status);
    }
    if (memberId) {
      conditions.push("p.member_id = ?");
      params.push(memberId);
    }

    const whereSql = `WHERE ${conditions.join(" AND ")}`;

    const [totalRow, rows] = await Promise.all([
      queryOne<{ total: number }>(
        `SELECT COUNT(*) AS total FROM payments p ${whereSql}`,
        params
      ),
      query<Record<string, unknown>>(
        `SELECT p.*,
                m.id AS m_id, m.full_name AS m_name, m.email AS m_email, m.member_code AS m_code,
                i.id AS inv_id, i.invoice_number AS inv_number, i.status AS inv_status,
                i.total_amount AS inv_total, i.issued_at AS inv_issued
         FROM payments p
         INNER JOIN members m ON m.id = p.member_id
         LEFT JOIN invoices i ON i.payment_id = p.id
         ${whereSql}
         ORDER BY p.created_at DESC
         LIMIT ? OFFSET ?`,
        [...params, limit, skip]
      ),
    ]);

    const items = rows.map((r) => ({
      id: r.id,
      tenant_id: r.tenant_id,
      member_id: r.member_id,
      membership_id: r.membership_id,
      amount: r.amount,
      currency: r.currency,
      method: r.method,
      status: r.status,
      reference: r.reference,
      gateway_provider: r.gateway_provider,
      description: r.description,
      paid_at: r.paid_at,
      created_at: r.created_at,
      member: {
        id: r.m_id,
        full_name: r.m_name,
        email: r.m_email,
        member_code: r.m_code,
      },
      invoice: r.inv_id
        ? {
            id: r.inv_id,
            invoice_number: r.inv_number,
            status: r.inv_status,
            total_amount: r.inv_total,
            issued_at: r.inv_issued,
          }
        : null,
    }));

    return sendSuccess(
      res,
      items,
      undefined,
      200,
      buildPaginationMeta(Number(totalRow?.total || 0), page, limit)
    );
  })
);

paymentsRouter.post(
  "/",
  requirePermissions(PERMISSIONS.PAYMENTS_WRITE),
  validate({ body: createPaymentSchema }),
  asyncHandler(async (req, res) => {
    const tenantId = getRequiredTenantId(req);
    const data = req.body;

    const member = await queryOne<{ id: string }>(
      "SELECT id FROM members WHERE id = ? AND tenant_id = ? LIMIT 1",
      [data.member_id, tenantId]
    );
    if (!member) throw AppError.notFound("Member not found in this gym.");

    if (data.membership_id) {
      const ms = await queryOne<{ id: string }>(
        "SELECT id FROM member_memberships WHERE id = ? AND tenant_id = ? LIMIT 1",
        [data.membership_id, tenantId]
      );
      if (!ms) throw AppError.badRequest("Membership record not found.");
    }

    const paymentId = newId();
    let invoiceId: string | null = null;
    const status = data.status ?? "COMPLETED";

    await withTransaction(async (conn) => {
      await execute(
        `INSERT INTO payments
          (id, tenant_id, member_id, membership_id, amount, currency, method, status, reference, gateway_provider, description, paid_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          paymentId,
          tenantId,
          data.member_id,
          data.membership_id ?? null,
          data.amount,
          data.currency ?? "USD",
          data.method ?? "CASH",
          status,
          data.reference ?? null,
          env.paymentGatewayProvider,
          data.description ?? "Gym Payment",
          status === "COMPLETED" ? new Date() : null,
        ],
        conn
      );

      if (data.generate_invoice !== false) {
        const tax = data.tax_amount ?? 0;
        const countRow = await queryOne<{ total: number }>(
          "SELECT COUNT(*) AS total FROM invoices WHERE tenant_id = ?",
          [tenantId],
          conn
        );
        const invoiceNumber = `INV-${new Date().getFullYear()}-${String(
          Number(countRow?.total || 0) + 1
        ).padStart(5, "0")}`;
        invoiceId = newId();

        await execute(
          `INSERT INTO invoices
            (id, tenant_id, member_id, payment_id, invoice_number, subtotal, tax_amount, total_amount, currency, status, line_items)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            invoiceId,
            tenantId,
            data.member_id,
            paymentId,
            invoiceNumber,
            data.amount,
            tax,
            data.amount + tax,
            data.currency ?? "USD",
            status === "COMPLETED" ? "PAID" : "ISSUED",
            JSON.stringify([
              {
                label: data.description ?? "Gym Payment",
                qty: 1,
                amount: data.amount,
              },
            ]),
          ],
          conn
        );
      }
    });

    const [payment, invoice] = await Promise.all([
      queryOne("SELECT * FROM payments WHERE id = ? LIMIT 1", [paymentId]),
      invoiceId
        ? queryOne<Record<string, unknown>>(
            "SELECT * FROM invoices WHERE id = ? LIMIT 1",
            [invoiceId]
          )
        : Promise.resolve(null),
    ]);

    await logAudit({
      req,
      action: "PAYMENT_RECORDED",
      entityType: "payment",
      entityId: paymentId,
      metadata: { amount: data.amount, status },
    });

    return sendSuccess(
      res,
      {
        payment,
        invoice: invoice
          ? { ...invoice, line_items: parseJson(invoice.line_items, null) }
          : null,
      },
      "Payment recorded successfully",
      201
    );
  })
);

paymentsRouter.patch(
  "/:id/status",
  requirePermissions(PERMISSIONS.PAYMENTS_WRITE),
  validate({
    params: idParamSchema,
    body: z.object({
      status: z.enum(["PENDING", "COMPLETED", "FAILED", "REFUNDED"]),
    }),
  }),
  asyncHandler(async (req, res) => {
    const tenantId = getRequiredTenantId(req);
    const id = req.params.id as string;

    const existing = await queryOne<{ id: string; paid_at: Date | null }>(
      "SELECT id, paid_at FROM payments WHERE id = ? AND tenant_id = ? LIMIT 1",
      [id, tenantId]
    );
    if (!existing) throw AppError.notFound("Payment not found.");

    const invoiceStatus =
      req.body.status === "COMPLETED"
        ? "PAID"
        : req.body.status === "REFUNDED"
          ? "VOID"
          : "ISSUED";

    await withTransaction(async (conn) => {
      await execute(
        "UPDATE payments SET status = ?, paid_at = ? WHERE id = ? AND tenant_id = ?",
        [
          req.body.status,
          req.body.status === "COMPLETED" ? new Date() : existing.paid_at,
          id,
          tenantId,
        ],
        conn
      );

      await execute(
        "UPDATE invoices SET status = ? WHERE payment_id = ? AND tenant_id = ?",
        [invoiceStatus, id, tenantId],
        conn
      );
    });

    const updated = await queryOne(
      "SELECT * FROM payments WHERE id = ? LIMIT 1",
      [id]
    );
    return sendSuccess(res, updated, "Payment status updated");
  })
);

paymentsRouter.get(
  "/invoices",
  requirePermissions(PERMISSIONS.INVOICES_READ),
  asyncHandler(async (req, res) => {
    const tenantId = getRequiredTenantId(req);
    const rows = await query<Record<string, unknown>>(
      `SELECT i.*,
              m.id AS m_id, m.full_name AS m_name, m.email AS m_email, m.address AS m_address,
              p.id AS p_id, p.method AS p_method, p.status AS p_status, p.reference AS p_ref
       FROM invoices i
       INNER JOIN members m ON m.id = i.member_id
       LEFT JOIN payments p ON p.id = i.payment_id
       WHERE i.tenant_id = ?
       ORDER BY i.issued_at DESC`,
      [tenantId]
    );

    return sendSuccess(
      res,
      rows.map((r) => ({
        id: r.id,
        invoice_number: r.invoice_number,
        subtotal: r.subtotal,
        tax_amount: r.tax_amount,
        total_amount: r.total_amount,
        currency: r.currency,
        status: r.status,
        issued_at: r.issued_at,
        line_items: parseJson(r.line_items, null),
        member: {
          id: r.m_id,
          full_name: r.m_name,
          email: r.m_email,
          address: r.m_address,
        },
        payment: r.p_id
          ? {
              id: r.p_id,
              method: r.p_method,
              status: r.p_status,
              reference: r.p_ref,
            }
          : null,
      }))
    );
  })
);
