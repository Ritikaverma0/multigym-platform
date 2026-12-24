import { Router } from "express";
import { z } from "zod";
import { execute, newId, query, queryOne } from "../config/db";
import { AppError } from "../utils/AppError";
import { asyncHandler } from "../utils/asyncHandler";
import { sendSuccess } from "../utils/apiResponse";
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

export const trainersRouter = Router();

trainersRouter.use(authenticate, requireTenant);

const createTrainerSchema = z.object({
  full_name: z.string().trim().min(2).max(120),
  email: z.string().trim().email().toLowerCase(),
  phone: z.string().trim().max(40).optional().nullable(),
  specialization: z.string().trim().max(150).optional().nullable(),
  certifications: z.string().trim().max(300).optional().nullable(),
  experience_years: z.coerce.number().int().min(0).max(60).optional(),
  bio: z.string().max(1000).optional().nullable(),
  photo_url: optionalUrlSchema,
  status: z.enum(["ACTIVE", "INACTIVE", "SUSPENDED"]).optional(),
});

const scheduleSchema = z.object({
  member_id: uuidSchema.optional().nullable(),
  title: z.string().trim().min(2).max(120),
  day_of_week: z.coerce.number().int().min(0).max(6),
  start_time: z.string().regex(/^\d{2}:\d{2}$/, "Use HH:mm format"),
  end_time: z.string().regex(/^\d{2}:\d{2}$/, "Use HH:mm format"),
  location: z.string().trim().max(120).optional().nullable(),
  notes: z.string().max(500).optional().nullable(),
});

trainersRouter.get(
  "/",
  requirePermissions(PERMISSIONS.TRAINERS_READ),
  asyncHandler(async (req, res) => {
    const tenantId = getRequiredTenantId(req);
    const trainers = await query<Record<string, unknown>>(
      `SELECT * FROM trainers WHERE tenant_id = ? ORDER BY created_at DESC`,
      [tenantId]
    );

    const enriched = await Promise.all(
      trainers.map(async (t) => {
        const trainerId = String(t.id);
        const [assignedMembers, scheduleRows] = await Promise.all([
          query(
            "SELECT id, full_name, status FROM members WHERE tenant_id = ? AND assigned_trainer_id = ?",
            [tenantId, trainerId]
          ),
          query<Record<string, unknown>>(
            `SELECT ts.*, m.id AS m_id, m.full_name AS m_name
             FROM training_schedules ts
             LEFT JOIN members m ON m.id = ts.member_id
             WHERE ts.tenant_id = ? AND ts.trainer_id = ? AND ts.is_active = 1
             ORDER BY ts.day_of_week ASC, ts.start_time ASC`,
            [tenantId, trainerId]
          ),
        ]);

        return {
          ...t,
          assigned_members: assignedMembers,
          training_schedules: scheduleRows.map((s) => ({
            ...s,
            m_id: undefined,
            m_name: undefined,
            member: s.m_id ? { id: s.m_id, full_name: s.m_name } : null,
          })),
          _count: {
            assigned_members: assignedMembers.length,
            training_schedules: scheduleRows.length,
          },
        };
      })
    );

    return sendSuccess(res, enriched);
  })
);

trainersRouter.post(
  "/",
  requirePermissions(PERMISSIONS.TRAINERS_WRITE),
  validate({ body: createTrainerSchema }),
  asyncHandler(async (req, res) => {
    const tenantId = getRequiredTenantId(req);
    const existing = await queryOne<{ id: string }>(
      "SELECT id FROM trainers WHERE tenant_id = ? AND email = ? LIMIT 1",
      [tenantId, req.body.email]
    );
    if (existing) {
      throw AppError.conflict("Trainer with this email already exists.");
    }

    const id = newId();
    await execute(
      `INSERT INTO trainers
        (id, tenant_id, full_name, email, phone, specialization, certifications, experience_years, bio, photo_url, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        tenantId,
        req.body.full_name,
        req.body.email,
        req.body.phone ?? null,
        req.body.specialization ?? null,
        req.body.certifications ?? null,
        req.body.experience_years ?? 0,
        req.body.bio ?? null,
        req.body.photo_url || null,
        req.body.status ?? "ACTIVE",
      ]
    );

    const trainer = await queryOne(
      "SELECT * FROM trainers WHERE id = ? LIMIT 1",
      [id]
    );

    await logAudit({
      req,
      action: "TRAINER_CREATED",
      entityType: "trainer",
      entityId: id,
    });
    return sendSuccess(res, trainer, "Trainer added successfully", 201);
  })
);

trainersRouter.put(
  "/:id",
  requirePermissions(PERMISSIONS.TRAINERS_WRITE),
  validate({ params: idParamSchema, body: createTrainerSchema.partial() }),
  asyncHandler(async (req, res) => {
    const tenantId = getRequiredTenantId(req);
    const id = req.params.id as string;

    const existing = await queryOne<{ id: string }>(
      "SELECT id FROM trainers WHERE id = ? AND tenant_id = ? LIMIT 1",
      [id, tenantId]
    );
    if (!existing) throw AppError.notFound("Trainer not found.");

    const sets: string[] = [];
    const params: Array<string | number | null> = [];
    for (const key of [
      "full_name",
      "email",
      "phone",
      "specialization",
      "certifications",
      "experience_years",
      "bio",
      "photo_url",
      "status",
    ] as const) {
      if (req.body[key] !== undefined) {
        sets.push(`${key} = ?`);
        params.push(req.body[key] ?? null);
      }
    }

    if (sets.length > 0) {
      await execute(
        `UPDATE trainers SET ${sets.join(", ")} WHERE id = ? AND tenant_id = ?`,
        [...params, id, tenantId]
      );
    }

    const updated = await queryOne(
      "SELECT * FROM trainers WHERE id = ? LIMIT 1",
      [id]
    );
    return sendSuccess(res, updated, "Trainer updated");
  })
);

trainersRouter.delete(
  "/:id",
  requirePermissions(PERMISSIONS.TRAINERS_DELETE),
  validate({ params: idParamSchema }),
  asyncHandler(async (req, res) => {
    const tenantId = getRequiredTenantId(req);
    const id = req.params.id as string;

    const result = await execute(
      "UPDATE trainers SET status = 'INACTIVE' WHERE id = ? AND tenant_id = ?",
      [id, tenantId]
    );
    if (result.affectedRows === 0) throw AppError.notFound("Trainer not found.");

    const updated = await queryOne(
      "SELECT * FROM trainers WHERE id = ? LIMIT 1",
      [id]
    );
    return sendSuccess(res, updated, "Trainer deactivated");
  })
);

trainersRouter.post(
  "/:id/assign-member",
  requirePermissions(PERMISSIONS.TRAINERS_WRITE),
  validate({
    params: idParamSchema,
    body: z.object({ member_id: uuidSchema }),
  }),
  asyncHandler(async (req, res) => {
    const tenantId = getRequiredTenantId(req);
    const trainerId = req.params.id as string;
    const { member_id } = req.body;

    const [trainer, member] = await Promise.all([
      queryOne<{ id: string }>(
        "SELECT id FROM trainers WHERE id = ? AND tenant_id = ? LIMIT 1",
        [trainerId, tenantId]
      ),
      queryOne<{ id: string }>(
        "SELECT id FROM members WHERE id = ? AND tenant_id = ? LIMIT 1",
        [member_id, tenantId]
      ),
    ]);
    if (!trainer) throw AppError.notFound("Trainer not found.");
    if (!member) throw AppError.notFound("Member not found.");

    await execute(
      "UPDATE members SET assigned_trainer_id = ? WHERE id = ? AND tenant_id = ?",
      [trainerId, member_id, tenantId]
    );
    const updated = await queryOne(
      "SELECT * FROM members WHERE id = ? LIMIT 1",
      [member_id]
    );
    return sendSuccess(res, updated, "Member assigned to trainer");
  })
);

trainersRouter.post(
  "/:id/schedules",
  requirePermissions(PERMISSIONS.TRAINERS_READ),
  validate({ params: idParamSchema, body: scheduleSchema }),
  asyncHandler(async (req, res) => {
    const tenantId = getRequiredTenantId(req);
    const trainerId = req.params.id as string;

    const trainer = await queryOne<{ id: string }>(
      "SELECT id FROM trainers WHERE id = ? AND tenant_id = ? LIMIT 1",
      [trainerId, tenantId]
    );
    if (!trainer) throw AppError.notFound("Trainer not found.");

    if (req.body.member_id) {
      const member = await queryOne<{ id: string }>(
        "SELECT id FROM members WHERE id = ? AND tenant_id = ? LIMIT 1",
        [req.body.member_id, tenantId]
      );
      if (!member) {
        throw AppError.badRequest("Member not found in this gym.");
      }
    }

    const id = newId();
    await execute(
      `INSERT INTO training_schedules
        (id, tenant_id, trainer_id, member_id, title, day_of_week, start_time, end_time, location, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        tenantId,
        trainerId,
        req.body.member_id ?? null,
        req.body.title,
        req.body.day_of_week,
        req.body.start_time,
        req.body.end_time,
        req.body.location ?? null,
        req.body.notes ?? null,
      ]
    );

    const schedule = await queryOne(
      "SELECT * FROM training_schedules WHERE id = ? LIMIT 1",
      [id]
    );
    return sendSuccess(res, schedule, "Training schedule created", 201);
  })
);

trainersRouter.delete(
  "/schedules/:id",
  requirePermissions(PERMISSIONS.TRAINERS_READ),
  validate({ params: idParamSchema }),
  asyncHandler(async (req, res) => {
    const tenantId = getRequiredTenantId(req);
    const id = req.params.id as string;

    const result = await execute(
      "DELETE FROM training_schedules WHERE id = ? AND tenant_id = ?",
      [id, tenantId]
    );
    if (result.affectedRows === 0) {
      throw AppError.notFound("Schedule not found.");
    }
    return sendSuccess(res, null, "Schedule removed");
  })
);
