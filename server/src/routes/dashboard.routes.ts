import { Router } from "express";
import { query, queryOne, toSqlDate } from "../config/db";
import { asyncHandler } from "../utils/asyncHandler";
import { sendSuccess } from "../utils/apiResponse";
import { authenticate, requirePermissions } from "../middleware/auth";
import { getRequiredTenantId, requireTenant } from "../middleware/tenant";
import { PERMISSIONS } from "../config/permissions";

export const dashboardRouter = Router();

dashboardRouter.use(authenticate, requireTenant);

/**
 * GET /api/dashboard/stats
 */
dashboardRouter.get(
  "/stats",
  requirePermissions(PERMISSIONS.DASHBOARD_READ),
  asyncHandler(async (req, res) => {
    const tenantId = getRequiredTenantId(req);
    const now = new Date();
    const startOfToday = new Date(now);
    startOfToday.setHours(0, 0, 0, 0);
    const todaySqlDate = toSqlDate(startOfToday);

    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    const in14Days = new Date(now);
    in14Days.setDate(in14Days.getDate() + 14);
    const in14DaysSql = toSqlDate(in14Days);

    const sevenDaysAgo = new Date(startOfToday);
    sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 6);

    const [
      memberCounts,
      expiredRow,
      todayAttendanceRow,
      monthlyRevenueRow,
      upcomingRows,
      recentMembers,
      distributionRows,
      recentAttendanceRows,
    ] = await Promise.all([
      queryOne<{ totalMembers: number; activeMembers: number }>(
        `SELECT
           COUNT(*) AS totalMembers,
           COALESCE(SUM(CASE WHEN status = 'ACTIVE' THEN 1 ELSE 0 END), 0) AS activeMembers
         FROM members
         WHERE tenant_id = ?`,
        [tenantId]
      ),
      queryOne<{ total: number }>(
        `SELECT COUNT(*) AS total
         FROM member_memberships
         WHERE tenant_id = ?
           AND (status = 'EXPIRED' OR (status = 'ACTIVE' AND end_date < ?))`,
        [tenantId, todaySqlDate]
      ),
      queryOne<{ total: number }>(
        `SELECT COUNT(*) AS total
         FROM attendance
         WHERE tenant_id = ? AND check_in_at >= ?`,
        [tenantId, startOfToday]
      ),
      queryOne<{ total: string | number | null }>(
        `SELECT COALESCE(SUM(amount), 0) AS total
         FROM payments
         WHERE tenant_id = ? AND status = 'COMPLETED' AND created_at >= ?`,
        [tenantId, startOfMonth]
      ),
      query<Record<string, unknown>>(
        `SELECT mm.id, mm.end_date,
                m.id AS member_id, m.full_name AS member_name, m.email AS member_email, m.phone AS member_phone,
                p.id AS plan_id, p.name AS plan_name
         FROM member_memberships mm
         INNER JOIN members m ON m.id = mm.member_id
         INNER JOIN membership_plans p ON p.id = mm.plan_id
         WHERE mm.tenant_id = ? AND mm.status = 'ACTIVE' AND mm.end_date BETWEEN ? AND ?
         ORDER BY mm.end_date ASC
         LIMIT 6`,
        [tenantId, todaySqlDate, in14DaysSql]
      ),
      query(
        `SELECT id, full_name, email, status, joining_date, created_at
         FROM members
         WHERE tenant_id = ?
         ORDER BY created_at DESC
         LIMIT 6`,
        [tenantId]
      ),
      query<{ name: string; count: number }>(
        `SELECT p.name, COUNT(mm.id) AS count
         FROM member_memberships mm
         INNER JOIN membership_plans p ON p.id = mm.plan_id
         WHERE mm.tenant_id = ? AND mm.status = 'ACTIVE'
         GROUP BY mm.plan_id, p.name`,
        [tenantId]
      ),
      query<{ check_in_at: Date }>(
        `SELECT check_in_at
         FROM attendance
         WHERE tenant_id = ? AND check_in_at >= ?`,
        [tenantId, sevenDaysAgo]
      ),
    ]);

    const dayCounts = new Map<string, number>();
    for (let i = 6; i >= 0; i--) {
      const d = new Date(startOfToday);
      d.setDate(d.getDate() - i);
      dayCounts.set(d.toISOString().slice(0, 10), 0);
    }
    for (const row of recentAttendanceRows) {
      const key = new Date(row.check_in_at).toISOString().slice(0, 10);
      if (dayCounts.has(key)) {
        dayCounts.set(key, (dayCounts.get(key) || 0) + 1);
      }
    }

    return sendSuccess(res, {
      totalMembers: Number(memberCounts?.totalMembers || 0),
      activeMembers: Number(memberCounts?.activeMembers || 0),
      expiredMemberships: Number(expiredRow?.total || 0),
      todayAttendance: Number(todayAttendanceRow?.total || 0),
      monthlyRevenue: Number(monthlyRevenueRow?.total || 0),
      upcomingExpirations: upcomingRows.map((r) => ({
        id: r.id,
        end_date: r.end_date,
        member: {
          id: r.member_id,
          full_name: r.member_name,
          email: r.member_email,
          phone: r.member_phone,
        },
        plan: { id: r.plan_id, name: r.plan_name },
      })),
      recentRegistrations: recentMembers,
      membershipDistribution: distributionRows.map((r) => ({
        name: r.name,
        count: Number(r.count),
      })),
      attendanceTrend: Array.from(dayCounts.entries()).map(([date, count]) => ({
        date,
        count,
      })),
    });
  })
);
