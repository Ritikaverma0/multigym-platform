import { Router } from "express";
import { z } from "zod";
import {
  execute,
  newId,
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

export const workoutsRouter = Router();

workoutsRouter.use(authenticate, requireTenant);

const exerciseInputSchema = z.object({
  day_label: z.string().trim().min(1).max(60).optional(),
  order_index: z.coerce.number().int().min(0).optional(),
  name: z.string().trim().min(1).max(120),
  muscle_group: z.string().trim().max(80).optional().nullable(),
  sets: z.coerce.number().int().min(1).max(30).optional(),
  reps: z.string().trim().min(1).max(40).optional(),
  rest_seconds: z.coerce.number().int().min(0).max(600).optional(),
  rpe: z.coerce.number().int().min(1).max(10).optional().nullable(),
  notes: z.string().max(500).optional().nullable(),
});

const createPlanSchema = z.object({
  name: z.string().trim().min(2).max(150),
  description: z.string().max(1000).optional().nullable(),
  goal: z.string().trim().min(2).max(60),
  difficulty: z.enum(["beginner", "intermediate", "advanced"]).optional(),
  duration_weeks: z.coerce.number().int().min(1).max(52).optional(),
  is_template: z.boolean().optional(),
  exercises: z.array(exerciseInputSchema).optional(),
});

const assignWorkoutSchema = z.object({
  member_id: uuidSchema,
  workout_plan_id: uuidSchema,
  start_date: z.string().optional(),
  end_date: z.string().optional().nullable(),
  notes: z.string().max(500).optional(),
});

const progressSchema = z.object({
  member_id: uuidSchema.optional(),
  assignment_id: uuidSchema.optional().nullable(),
  exercise_id: uuidSchema.optional().nullable(),
  sets_done: z.coerce.number().int().min(0).max(50).optional(),
  reps_done: z.string().trim().max(40).optional(),
  weight_kg: z.coerce.number().min(0).max(1000).optional(),
  body_weight_kg: z.coerce.number().min(0).max(500).optional(),
  duration_min: z.coerce.number().int().min(0).max(600).optional(),
  notes: z.string().max(500).optional(),
});

workoutsRouter.get(
  "/plans",
  requirePermissions(PERMISSIONS.WORKOUTS_READ),
  asyncHandler(async (req, res) => {
    const tenantId = getRequiredTenantId(req);
    const plans = await query<Record<string, unknown>>(
      `SELECT wp.*, u.id AS c_id, u.full_name AS c_name,
              (SELECT COUNT(*) FROM workout_assignments wa WHERE wa.workout_plan_id = wp.id) AS assign_count
       FROM workout_plans wp
       LEFT JOIN users u ON u.id = wp.created_by
       WHERE wp.tenant_id = ?
       ORDER BY wp.created_at DESC`,
      [tenantId]
    );

    const enriched = await Promise.all(
      plans.map(async (p) => {
        const exercises = await query(
          `SELECT * FROM exercises
           WHERE workout_plan_id = ?
           ORDER BY day_label ASC, order_index ASC`,
          [String(p.id)]
        );
        return {
          ...p,
          c_id: undefined,
          c_name: undefined,
          assign_count: undefined,
          is_template: toBool(p.is_template),
          exercises,
          creator: p.c_id ? { id: p.c_id, full_name: p.c_name } : null,
          _count: { assignments: Number(p.assign_count || 0) },
        };
      })
    );

    return sendSuccess(res, enriched);
  })
);

workoutsRouter.post(
  "/plans",
  requirePermissions(PERMISSIONS.WORKOUTS_WRITE),
  validate({ body: createPlanSchema }),
  asyncHandler(async (req, res) => {
    const tenantId = getRequiredTenantId(req);
    const { exercises, ...planData } = req.body;
    const planId = newId();

    await withTransaction(async (conn) => {
      await execute(
        `INSERT INTO workout_plans
          (id, tenant_id, created_by, name, description, goal, difficulty, duration_weeks, is_template)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          planId,
          tenantId,
          req.user!.id,
          planData.name,
          planData.description ?? null,
          planData.goal,
          planData.difficulty ?? "intermediate",
          planData.duration_weeks ?? 4,
          planData.is_template ? 1 : 0,
        ],
        conn
      );

      if (Array.isArray(exercises) && exercises.length > 0) {
        for (let idx = 0; idx < exercises.length; idx++) {
          const ex = exercises[idx] as z.infer<typeof exerciseInputSchema>;
          await execute(
            `INSERT INTO exercises
              (id, workout_plan_id, day_label, order_index, name, muscle_group, sets, reps, rest_seconds, rpe, notes)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              newId(),
              planId,
              ex.day_label ?? "Day 1",
              ex.order_index ?? idx,
              ex.name,
              ex.muscle_group ?? null,
              ex.sets ?? 3,
              ex.reps ?? "8-12",
              ex.rest_seconds ?? 60,
              ex.rpe ?? null,
              ex.notes ?? null,
            ],
            conn
          );
        }
      }
    });

    const [plan, exRows] = await Promise.all([
      queryOne<Record<string, unknown>>(
        "SELECT * FROM workout_plans WHERE id = ? LIMIT 1",
        [planId]
      ),
      query("SELECT * FROM exercises WHERE workout_plan_id = ?", [planId]),
    ]);

    return sendSuccess(
      res,
      {
        ...plan,
        is_template: toBool(plan?.is_template),
        exercises: exRows,
      },
      "Workout plan created",
      201
    );
  })
);

workoutsRouter.post(
  "/plans/:id/exercises",
  requirePermissions(PERMISSIONS.WORKOUTS_WRITE),
  validate({ params: idParamSchema, body: exerciseInputSchema }),
  asyncHandler(async (req, res) => {
    const tenantId = getRequiredTenantId(req);
    const planId = req.params.id as string;

    const plan = await queryOne<{ id: string }>(
      "SELECT id FROM workout_plans WHERE id = ? AND tenant_id = ? LIMIT 1",
      [planId, tenantId]
    );
    if (!plan) throw AppError.notFound("Workout plan not found.");

    const id = newId();
    await execute(
      `INSERT INTO exercises
        (id, workout_plan_id, day_label, order_index, name, muscle_group, sets, reps, rest_seconds, rpe, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        planId,
        req.body.day_label ?? "Day 1",
        req.body.order_index ?? 0,
        req.body.name,
        req.body.muscle_group ?? null,
        req.body.sets ?? 3,
        req.body.reps ?? "8-12",
        req.body.rest_seconds ?? 60,
        req.body.rpe ?? null,
        req.body.notes ?? null,
      ]
    );

    const exercise = await queryOne(
      "SELECT * FROM exercises WHERE id = ? LIMIT 1",
      [id]
    );
    return sendSuccess(res, exercise, "Exercise added", 201);
  })
);

workoutsRouter.delete(
  "/plans/:id",
  requirePermissions(PERMISSIONS.WORKOUTS_DELETE),
  validate({ params: idParamSchema }),
  asyncHandler(async (req, res) => {
    const tenantId = getRequiredTenantId(req);
    const id = req.params.id as string;

    const result = await execute(
      "DELETE FROM workout_plans WHERE id = ? AND tenant_id = ?",
      [id, tenantId]
    );
    if (result.affectedRows === 0) {
      throw AppError.notFound("Workout plan not found.");
    }
    return sendSuccess(res, null, "Workout plan deleted");
  })
);

workoutsRouter.get(
  "/assignments",
  requirePermissions(PERMISSIONS.WORKOUTS_READ),
  asyncHandler(async (req, res) => {
    const tenantId = getRequiredTenantId(req);
    const memberId =
      typeof req.query.memberId === "string" ? req.query.memberId.trim() : "";

    const conditions = ["wa.tenant_id = ?"];
    const params: string[] = [tenantId];

    if (req.user!.roles.length === 1 && req.user!.roles[0] === "MEMBER") {
      if (!req.user!.memberId) return sendSuccess(res, []);
      conditions.push("wa.member_id = ?");
      params.push(req.user!.memberId);
    } else if (memberId) {
      conditions.push("wa.member_id = ?");
      params.push(memberId);
    }

    const rows = await query<Record<string, unknown>>(
      `SELECT wa.*,
              m.id AS m_id, m.full_name AS m_name, m.member_code AS m_code,
              wp.id AS wp_id, wp.name AS wp_name, wp.description AS wp_desc,
              wp.goal AS wp_goal, wp.difficulty AS wp_difficulty, wp.duration_weeks AS wp_weeks,
              u.id AS u_id, u.full_name AS u_name
       FROM workout_assignments wa
       INNER JOIN members m ON m.id = wa.member_id
       INNER JOIN workout_plans wp ON wp.id = wa.workout_plan_id
       LEFT JOIN users u ON u.id = wa.assigned_by
       WHERE ${conditions.join(" AND ")}
       ORDER BY wa.created_at DESC`,
      params
    );

    const assignments = await Promise.all(
      rows.map(async (r) => {
        const exercises = await query(
          "SELECT * FROM exercises WHERE workout_plan_id = ? ORDER BY day_label ASC, order_index ASC",
          [String(r.wp_id)]
        );
        return {
          id: r.id,
          member_id: r.member_id,
          workout_plan_id: r.workout_plan_id,
          start_date: r.start_date,
          end_date: r.end_date,
          status: r.status,
          notes: r.notes,
          created_at: r.created_at,
          member: {
            id: r.m_id,
            full_name: r.m_name,
            member_code: r.m_code,
          },
          workout_plan: {
            id: r.wp_id,
            name: r.wp_name,
            description: r.wp_desc,
            goal: r.wp_goal,
            difficulty: r.wp_difficulty,
            duration_weeks: r.wp_weeks,
            exercises,
          },
          assigner: r.u_id ? { id: r.u_id, full_name: r.u_name } : null,
        };
      })
    );

    return sendSuccess(res, assignments);
  })
);

workoutsRouter.post(
  "/assignments",
  requirePermissions(PERMISSIONS.WORKOUTS_WRITE),
  validate({ body: assignWorkoutSchema }),
  asyncHandler(async (req, res) => {
    const tenantId = getRequiredTenantId(req);
    const { member_id, workout_plan_id, start_date, end_date, notes } = req.body;

    const [member, plan] = await Promise.all([
      queryOne(
        "SELECT * FROM members WHERE id = ? AND tenant_id = ? LIMIT 1",
        [member_id, tenantId]
      ),
      queryOne(
        "SELECT * FROM workout_plans WHERE id = ? AND tenant_id = ? LIMIT 1",
        [workout_plan_id, tenantId]
      ),
    ]);
    if (!member) throw AppError.notFound("Member not found.");
    if (!plan) throw AppError.notFound("Workout plan not found.");

    const id = newId();
    await execute(
      `INSERT INTO workout_assignments
        (id, tenant_id, member_id, workout_plan_id, assigned_by, start_date, end_date, status, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'ACTIVE', ?)`,
      [
        id,
        tenantId,
        member_id,
        workout_plan_id,
        req.user!.id,
        start_date ? new Date(start_date) : new Date(),
        end_date ? toSqlDate(end_date) : null,
        notes ?? null,
      ]
    );

    const assignment = await queryOne(
      "SELECT * FROM workout_assignments WHERE id = ? LIMIT 1",
      [id]
    );
    return sendSuccess(
      res,
      { ...assignment, member, workout_plan: plan },
      "Workout assigned to member",
      201
    );
  })
);

workoutsRouter.get(
  "/progress",
  requirePermissions(PERMISSIONS.WORKOUTS_READ),
  asyncHandler(async (req, res) => {
    const tenantId = getRequiredTenantId(req);
    const memberId =
      typeof req.query.memberId === "string" ? req.query.memberId.trim() : "";

    const conditions = ["wp.tenant_id = ?"];
    const params: string[] = [tenantId];

    if (req.user!.roles.length === 1 && req.user!.roles[0] === "MEMBER") {
      if (!req.user!.memberId) return sendSuccess(res, []);
      conditions.push("wp.member_id = ?");
      params.push(req.user!.memberId);
    } else if (memberId) {
      conditions.push("wp.member_id = ?");
      params.push(memberId);
    }

    const rows = await query<Record<string, unknown>>(
      `SELECT wp.*,
              m.id AS m_id, m.full_name AS m_name,
              e.id AS e_id, e.name AS e_name, e.muscle_group AS e_group
       FROM workout_progress wp
       INNER JOIN members m ON m.id = wp.member_id
       LEFT JOIN exercises e ON e.id = wp.exercise_id
       WHERE ${conditions.join(" AND ")}
       ORDER BY wp.completed_at DESC
       LIMIT 100`,
      params
    );

    return sendSuccess(
      res,
      rows.map((r) => ({
        id: r.id,
        member_id: r.member_id,
        assignment_id: r.assignment_id,
        exercise_id: r.exercise_id,
        completed_at: r.completed_at,
        sets_done: r.sets_done,
        reps_done: r.reps_done,
        weight_kg: r.weight_kg,
        body_weight_kg: r.body_weight_kg,
        duration_min: r.duration_min,
        notes: r.notes,
        member: { id: r.m_id, full_name: r.m_name },
        exercise: r.e_id
          ? { id: r.e_id, name: r.e_name, muscle_group: r.e_group }
          : null,
      }))
    );
  })
);

workoutsRouter.post(
  "/progress",
  requirePermissions(PERMISSIONS.WORKOUT_PROGRESS_WRITE),
  validate({ body: progressSchema }),
  asyncHandler(async (req, res) => {
    const tenantId = getRequiredTenantId(req);
    const isOnlyMember =
      req.user!.roles.length === 1 && req.user!.roles[0] === "MEMBER";

    const memberId = isOnlyMember ? req.user!.memberId : req.body.member_id;
    if (!memberId) {
      throw AppError.badRequest(
        "Member ID is required to log workout progress."
      );
    }

    const member = await queryOne<{ id: string }>(
      "SELECT id FROM members WHERE id = ? AND tenant_id = ? LIMIT 1",
      [memberId, tenantId]
    );
    if (!member) throw AppError.notFound("Member not found in this gym.");

    const id = newId();
    await execute(
      `INSERT INTO workout_progress
        (id, tenant_id, member_id, assignment_id, exercise_id, sets_done, reps_done, weight_kg, body_weight_kg, duration_min, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        tenantId,
        memberId,
        req.body.assignment_id ?? null,
        req.body.exercise_id ?? null,
        req.body.sets_done ?? null,
        req.body.reps_done ?? null,
        req.body.weight_kg ?? null,
        req.body.body_weight_kg ?? null,
        req.body.duration_min ?? null,
        req.body.notes ?? null,
      ]
    );

    const log = await queryOne(
      "SELECT * FROM workout_progress WHERE id = ? LIMIT 1",
      [id]
    );
    return sendSuccess(res, log, "Workout progress logged", 201);
  })
);
