import { Router, type Request, type Response } from "express";
import { z } from "zod";
import { execute, newId, parseJson, queryOne } from "../config/db";
import { generateTrainingPlan } from "../lib/ai";
import { authenticate } from "../middleware/auth";
import { getRequiredTenantId, requireTenant } from "../middleware/tenant";
import { validate } from "../middleware/validate";
import { asyncHandler } from "../utils/asyncHandler";
import { sendSuccess } from "../utils/apiResponse";
import { AppError } from "../utils/AppError";

export const profileRouter = Router();

profileRouter.use(authenticate, requireTenant);

const profileSchema = z.object({
  goal: z.string().trim().min(1).max(20),
  experience: z.string().trim().min(1).max(20),
  daysPerWeek: z.coerce.number().int().min(1).max(7),
  sessionLength: z.coerce.number().int().min(15).max(180),
  equipment: z.string().trim().min(1).max(20),
  injuries: z.string().max(500).optional().nullable(),
  preferredSplit: z.string().trim().min(1).max(20),
});

/**
 * POST /api/profile
 */
profileRouter.post(
  "/",
  validate({ body: profileSchema }),
  asyncHandler(async (req: Request, res: Response) => {
    const userId = req.user!.id;
    const tenantId = getRequiredTenantId(req);

    const {
      goal,
      experience,
      daysPerWeek,
      sessionLength,
      equipment,
      injuries,
      preferredSplit,
    } = req.body;

    await execute(
      `INSERT INTO user_profiles
        (user_id, tenant_id, goal, experience, days_per_week, session_length, equipment, injuries, preferred_split, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         tenant_id = VALUES(tenant_id),
         goal = VALUES(goal),
         experience = VALUES(experience),
         days_per_week = VALUES(days_per_week),
         session_length = VALUES(session_length),
         equipment = VALUES(equipment),
         injuries = VALUES(injuries),
         preferred_split = VALUES(preferred_split),
         updated_at = VALUES(updated_at)`,
      [
        userId,
        tenantId,
        goal,
        experience,
        daysPerWeek,
        sessionLength,
        equipment,
        injuries || null,
        preferredSplit,
        new Date(),
      ]
    );

    const saved = await queryOne(
      "SELECT * FROM user_profiles WHERE user_id = ? LIMIT 1",
      [userId]
    );
    return sendSuccess(res, saved, "Fitness profile saved");
  })
);

export const planRouter = Router();
planRouter.use(authenticate, requireTenant);

/**
 * POST /api/plan/generate
 */
planRouter.post(
  "/generate",
  asyncHandler(async (req: Request, res: Response) => {
    const userId = req.user!.id;
    const tenantId = getRequiredTenantId(req);

    const profile = await queryOne<Record<string, unknown>>(
      "SELECT * FROM user_profiles WHERE user_id = ? AND tenant_id = ? LIMIT 1",
      [userId, tenantId]
    );

    if (!profile) {
      throw AppError.badRequest(
        "Fitness profile not found. Complete your onboarding preferences first."
      );
    }

    const latestPlan = await queryOne<{ version: number }>(
      `SELECT version FROM training_plans
       WHERE user_id = ? AND tenant_id = ?
       ORDER BY created_at DESC
       LIMIT 1`,
      [userId, tenantId]
    );

    const nextVersion = latestPlan ? Number(latestPlan.version) + 1 : 1;
    const planJson = await generateTrainingPlan(profile);
    const planText = JSON.stringify(planJson, null, 2);
    const id = newId();
    const createdAt = new Date();

    await execute(
      `INSERT INTO training_plans (id, tenant_id, user_id, plan_json, plan_text, version, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [id, tenantId, userId, JSON.stringify(planJson), planText, nextVersion, createdAt]
    );

    return sendSuccess(
      res,
      {
        id,
        version: nextVersion,
        createdAt,
        planJson,
      },
      "AI training plan generated",
      201
    );
  })
);

/**
 * GET /api/plan/current
 */
planRouter.get(
  "/current",
  asyncHandler(async (req: Request, res: Response) => {
    const userId = req.user!.id;
    const tenantId = getRequiredTenantId(req);

    const plan = await queryOne<{
      id: string;
      user_id: string;
      plan_json: unknown;
      plan_text: string;
      version: number;
      created_at: Date;
    }>(
      `SELECT * FROM training_plans
       WHERE user_id = ? AND tenant_id = ?
       ORDER BY created_at DESC
       LIMIT 1`,
      [userId, tenantId]
    );

    if (!plan) {
      throw AppError.notFound("No AI training plan found.");
    }

    return sendSuccess(res, {
      id: plan.id,
      userId: plan.user_id,
      planJson: parseJson(plan.plan_json, null),
      planText: plan.plan_text,
      version: plan.version,
      createdAt: plan.created_at,
    });
  })
);
