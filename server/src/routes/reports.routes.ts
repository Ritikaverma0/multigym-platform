import { Router } from "express";
import { query, queryOne } from "../config/db";
import { asyncHandler } from "../utils/asyncHandler";
import { sendSuccess } from "../utils/apiResponse";
import { authenticate, requirePermissions } from "../middleware/auth";
import { getRequiredTenantId, requireTenant } from "../middleware/tenant";
import { PERMISSIONS } from "../config/permissions";

export const reportsRouter = Router();

reportsRouter.use(
  authenticate,
  requireTenant,
  requirePermissions(PERMISSIONS.REPORTS_READ)
);

function parseDateRange(queryObj: Record<string, unknown>) {
  const now = new Date();
  const defaultFrom = new Date(now.getFullYear(), now.getMonth() - 5, 1);

  const from =
    typeof queryObj.from === "string" && !Number.isNaN(Date.parse(queryObj.from))
      ? new Date(queryObj.from)
      : defaultFrom;
  const to =
    typeof queryObj.to === "string" && !Number.isNaN(Date.parse(queryObj.to))
      ? new Date(queryObj.to)
      : now;
  to.setHours(23, 59, 59, 999);
  return { from, to };
}

/**
 * GET /api/reports/overview
 */
reportsRouter.get(
  "/overview",
  asyncHandler(async (req, res) => {
    const tenantId = getRequiredTenantId(req);
    const { from, to } = parseDateRange(req.query);

    const [
      payments,
      members,
      attendance,
      membershipBreakdown,
      trainers,
    ] = await Promise.all([
      query<{
        amount: string;
        status: string;
        method: string;
        created_at: Date;
      }>(
        `SELECT amount, status, method, created_at
         FROM payments
         WHERE tenant_id = ? AND created_at BETWEEN ? AND ?
         ORDER BY created_at ASC`,
        [tenantId, from, to]
      ),
      query<{ id: string; status: string; created_at: Date }>(
        `SELECT id, status, created_at
         FROM members
         WHERE tenant_id = ? AND created_at BETWEEN ? AND ?
         ORDER BY created_at ASC`,
        [tenantId, from, to]
      ),
      query<{ check_in_at: Date }>(
        `SELECT check_in_at
         FROM attendance
         WHERE tenant_id = ? AND check_in_at BETWEEN ? AND ?`,
        [tenantId, from, to]
      ),
      queryOne<{
        activeCount: number;
        expiredCount: number;
        cancelledCount: number;
      }>(
        `SELECT
           COALESCE(SUM(CASE WHEN status = 'ACTIVE' THEN 1 ELSE 0 END), 0) AS activeCount,
           COALESCE(SUM(CASE WHEN status = 'EXPIRED' THEN 1 ELSE 0 END), 0) AS expiredCount,
           COALESCE(SUM(CASE WHEN status = 'CANCELLED' THEN 1 ELSE 0 END), 0) AS cancelledCount
         FROM member_memberships
         WHERE tenant_id = ?`,
        [tenantId]
      ),
      query<{
        id: string;
        full_name: string;
        specialization: string | null;
        status: string;
        assigned_members: number;
        scheduled_sessions: number;
      }>(
        `SELECT tr.id, tr.full_name, tr.specialization, tr.status,
                (SELECT COUNT(*) FROM members m WHERE m.assigned_trainer_id = tr.id) AS assigned_members,
                (SELECT COUNT(*) FROM training_schedules ts WHERE ts.trainer_id = tr.id) AS scheduled_sessions
         FROM trainers tr
         WHERE tr.tenant_id = ?`,
        [tenantId]
      ),
    ]);

    const revenueByMonth = new Map<string, number>();
    const membersByMonth = new Map<string, number>();
    const attendanceByMonth = new Map<string, number>();
    const paymentsByMethod = new Map<string, number>();

    let totalRevenue = 0;
    let pendingRevenue = 0;

    for (const p of payments) {
      const month = new Date(p.created_at).toISOString().slice(0, 7);
      const amount = Number(p.amount);
      if (p.status === "COMPLETED") {
        totalRevenue += amount;
        revenueByMonth.set(month, (revenueByMonth.get(month) || 0) + amount);
        paymentsByMethod.set(
          p.method,
          (paymentsByMethod.get(p.method) || 0) + amount
        );
      } else if (p.status === "PENDING") {
        pendingRevenue += amount;
      }
    }

    for (const m of members) {
      const month = new Date(m.created_at).toISOString().slice(0, 7);
      membersByMonth.set(month, (membersByMonth.get(month) || 0) + 1);
    }

    for (const a of attendance) {
      const month = new Date(a.check_in_at).toISOString().slice(0, 7);
      attendanceByMonth.set(month, (attendanceByMonth.get(month) || 0) + 1);
    }

    const months = Array.from(
      new Set([
        ...revenueByMonth.keys(),
        ...membersByMonth.keys(),
        ...attendanceByMonth.keys(),
      ])
    ).sort();

    const activeMemberships = Number(membershipBreakdown?.activeCount || 0);
    const expiredMemberships = Number(membershipBreakdown?.expiredCount || 0);
    const cancelledMemberships = Number(
      membershipBreakdown?.cancelledCount || 0
    );

    return sendSuccess(res, {
      range: { from: from.toISOString(), to: to.toISOString() },
      summary: {
        totalRevenue: Number(totalRevenue.toFixed(2)),
        pendingRevenue: Number(pendingRevenue.toFixed(2)),
        totalPayments: payments.length,
        newMembers: members.length,
        totalCheckIns: attendance.length,
        activeMemberships,
        expiredMemberships,
        cancelledMemberships,
      },
      monthlySeries: months.map((month) => ({
        month,
        revenue: Number((revenueByMonth.get(month) || 0).toFixed(2)),
        newMembers: membersByMonth.get(month) || 0,
        checkIns: attendanceByMonth.get(month) || 0,
      })),
      membershipStatusBreakdown: [
        { name: "Active", value: activeMemberships },
        { name: "Expired", value: expiredMemberships },
        { name: "Cancelled", value: cancelledMemberships },
      ],
      paymentsByMethod: Array.from(paymentsByMethod.entries()).map(
        ([method, amount]) => ({
          method,
          amount: Number(amount.toFixed(2)),
        })
      ),
      trainerPerformance: trainers.map((t) => ({
        id: t.id,
        name: t.full_name,
        specialization: t.specialization || "General Fitness",
        status: t.status,
        assignedMembers: Number(t.assigned_members || 0),
        scheduledSessions: Number(t.scheduled_sessions || 0),
      })),
    });
  })
);

/**
 * GET /api/reports/export/payments
 */
reportsRouter.get(
  "/export/payments",
  asyncHandler(async (req, res) => {
    const tenantId = getRequiredTenantId(req);
    const { from, to } = parseDateRange(req.query);

    const payments = await query<{
      created_at: Date;
      invoice_number: string | null;
      full_name: string;
      email: string;
      amount: string;
      currency: string;
      method: string;
      status: string;
      description: string | null;
    }>(
      `SELECT p.created_at, i.invoice_number, m.full_name, m.email,
              p.amount, p.currency, p.method, p.status, p.description
       FROM payments p
       INNER JOIN members m ON m.id = p.member_id
       LEFT JOIN invoices i ON i.payment_id = p.id
       WHERE p.tenant_id = ? AND p.created_at BETWEEN ? AND ?
       ORDER BY p.created_at DESC`,
      [tenantId, from, to]
    );

    const escapeCsv = (val: unknown) => {
      const str = String(val ?? "");
      return `"${str.replace(/"/g, '""')}"`;
    };

    const header = [
      "Date",
      "Invoice",
      "Member",
      "Email",
      "Amount",
      "Currency",
      "Method",
      "Status",
      "Description",
    ].join(",");

    const rows = payments.map((p) =>
      [
        new Date(p.created_at).toISOString(),
        p.invoice_number || "",
        p.full_name,
        p.email,
        Number(p.amount).toFixed(2),
        p.currency,
        p.method,
        p.status,
        p.description || "",
      ]
        .map(escapeCsv)
        .join(",")
    );

    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="payments-report.csv"`
    );
    res.send([header, ...rows].join("\n"));
  })
);
