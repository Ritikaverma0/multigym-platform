import { Router } from "express";
import { parseJson, query, queryOne } from "../config/db";
import { AppError } from "../utils/AppError";
import { asyncHandler } from "../utils/asyncHandler";
import { sendSuccess } from "../utils/apiResponse";
import { authenticate, requirePermissions } from "../middleware/auth";
import { getRequiredTenantId, requireTenant } from "../middleware/tenant";
import { PERMISSIONS } from "../config/permissions";

export const portalRouter = Router();

portalRouter.use(
  authenticate,
  requireTenant,
  requirePermissions(PERMISSIONS.PORTAL_READ)
);

/**
 * GET /api/portal/me
 */
portalRouter.get(
  "/me",
  asyncHandler(async (req, res) => {
    const tenantId = getRequiredTenantId(req);
    const member = await queryOne<Record<string, unknown>>(
      `SELECT m.*,
              tr.id AS tr_id, tr.full_name AS tr_name, tr.email AS tr_email,
              tr.specialization AS tr_spec, tr.phone AS tr_phone
       FROM members m
       LEFT JOIN trainers tr ON tr.id = m.assigned_trainer_id
       WHERE m.tenant_id = ? AND m.user_id = ?
       LIMIT 1`,
      [tenantId, req.user!.id]
    );

    if (!member) {
      throw AppError.notFound("No member profile is linked to this account.");
    }

    const memberId = String(member.id);

    const [
      membershipRows,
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
        [memberId, tenantId]
      ),
      query<Record<string, unknown>>(
        `SELECT p.*, i.invoice_number AS inv_number, i.status AS inv_status, i.total_amount AS inv_total
         FROM payments p
         LEFT JOIN invoices i ON i.payment_id = p.id
         WHERE p.member_id = ? AND p.tenant_id = ?
         ORDER BY p.created_at DESC
         LIMIT 25`,
        [memberId, tenantId]
      ),
      query(
        `SELECT * FROM attendance
         WHERE member_id = ? AND tenant_id = ?
         ORDER BY check_in_at DESC
         LIMIT 20`,
        [memberId, tenantId]
      ),
      query<Record<string, unknown>>(
        `SELECT wa.*, wp.id AS wp_id, wp.name AS wp_name, wp.description AS wp_desc,
                wp.goal AS wp_goal, wp.difficulty AS wp_difficulty, wp.duration_weeks AS wp_weeks
         FROM workout_assignments wa
         INNER JOIN workout_plans wp ON wp.id = wa.workout_plan_id
         WHERE wa.member_id = ? AND wa.tenant_id = ?
         ORDER BY wa.created_at DESC`,
        [memberId, tenantId]
      ),
      query<Record<string, unknown>>(
        `SELECT wp.*, e.name AS e_name, e.muscle_group AS e_group
         FROM workout_progress wp
         LEFT JOIN exercises e ON e.id = wp.exercise_id
         WHERE wp.member_id = ? AND wp.tenant_id = ?
         ORDER BY wp.completed_at DESC
         LIMIT 20`,
        [memberId, tenantId]
      ),
    ]);

    const workoutAssignments = await Promise.all(
      assignmentRows.map(async (wa) => {
        const exercises = await query(
          "SELECT * FROM exercises WHERE workout_plan_id = ? ORDER BY day_label ASC, order_index ASC",
          [String(wa.wp_id)]
        );
        return {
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
            description: wa.wp_desc,
            goal: wa.wp_goal,
            difficulty: wa.wp_difficulty,
            duration_weeks: wa.wp_weeks,
            exercises,
          },
        };
      })
    );

    return sendSuccess(res, {
      ...member,
      tr_id: undefined,
      tr_name: undefined,
      tr_email: undefined,
      tr_spec: undefined,
      tr_phone: undefined,
      assigned_trainer: member.tr_id
        ? {
            id: member.tr_id,
            full_name: member.tr_name,
            email: member.tr_email,
            specialization: member.tr_spec,
            phone: member.tr_phone,
          }
        : null,
      memberships: membershipRows.map((ms) => ({
        id: ms.id,
        start_date: ms.start_date,
        end_date: ms.end_date,
        price_paid: ms.price_paid,
        status: ms.status,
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
        inv_number: undefined,
        inv_status: undefined,
        inv_total: undefined,
        invoice: p.inv_number
          ? {
              invoice_number: p.inv_number,
              status: p.inv_status,
              total_amount: p.inv_total,
            }
          : null,
      })),
      attendance: attendanceRows,
      workout_assignments: workoutAssignments,
      workout_progress: progressRows.map((r) => ({
        ...r,
        e_name: undefined,
        e_group: undefined,
        exercise: r.e_name
          ? { name: r.e_name, muscle_group: r.e_group }
          : null,
      })),
    });
  })
);
