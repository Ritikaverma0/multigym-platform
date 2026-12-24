import { Router } from "express";
import { z } from "zod";
import {
  execute,
  newId,
  parseJson,
  query,
  queryOne,
  toBool,
  withTransaction,
} from "../config/db";
import { env } from "../config/env";
import { AppError } from "../utils/AppError";
import { asyncHandler } from "../utils/asyncHandler";
import { sendSuccess } from "../utils/apiResponse";
import { hashPassword } from "../utils/crypto";
import { buildPaginationMeta, parsePagination } from "../utils/pagination";
import { authenticate, requireRoles } from "../middleware/auth";
import { validate } from "../middleware/validate";
import { idParamSchema, slugSchema, hexColorSchema } from "../validators/common";
import { logAudit } from "../services/audit.service";

export const platformRouter = Router();

platformRouter.use(authenticate, requireRoles("SUPER_ADMIN"));

const createTenantSchema = z.object({
  name: z.string().trim().min(2).max(120),
  slug: slugSchema,
  contactEmail: z.string().trim().email().toLowerCase(),
  contactPhone: z.string().trim().max(40).optional(),
  timezone: z.string().trim().max(60).optional(),
  currency: z.string().trim().max(10).optional(),
  status: z.enum(["ACTIVE", "TRIAL", "SUSPENDED", "INACTIVE"]).optional(),
  ownerName: z.string().trim().min(2).max(120),
  ownerPassword: z.string().min(8).max(128),
  primaryColor: hexColorSchema.optional(),
  planName: z.string().trim().min(2).max(80).optional(),
  monthlyPrice: z.coerce.number().min(0).optional(),
  customDomain: z.string().trim().toLowerCase().max(255).optional(),
});

const updateTenantSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  contactEmail: z.string().trim().email().toLowerCase().optional(),
  contactPhone: z.string().trim().max(40).optional().nullable(),
  timezone: z.string().trim().max(60).optional(),
  currency: z.string().trim().max(10).optional(),
});

const updateStatusSchema = z.object({
  status: z.enum(["ACTIVE", "TRIAL", "SUSPENDED", "INACTIVE"]),
});

const upsertSubscriptionSchema = z.object({
  planName: z.string().trim().min(2).max(80),
  monthlyPrice: z.coerce.number().min(0),
  currency: z.string().trim().max(10).optional(),
  billingCycle: z.enum(["MONTHLY", "ANNUAL"]).optional(),
  status: z.enum(["TRIAL", "ACTIVE", "PAST_DUE", "CANCELLED"]),
  maxMembers: z.coerce.number().int().min(1).optional(),
  maxStaff: z.coerce.number().int().min(1).optional(),
  currentPeriodEnd: z.string().datetime().optional(),
  notes: z.string().max(500).optional(),
});

/**
 * GET /api/platform/stats
 */
platformRouter.get(
  "/stats",
  asyncHandler(async (_req, res) => {
    const [
      counts,
      memberCount,
      subscriptions,
      recentTenants,
      recentActivityRows,
    ] = await Promise.all([
      queryOne<{
        totalGyms: number;
        activeGyms: number;
        trialGyms: number;
        suspendedGyms: number;
      }>(
        `SELECT
           COUNT(*) AS totalGyms,
           COALESCE(SUM(CASE WHEN status = 'ACTIVE' THEN 1 ELSE 0 END), 0) AS activeGyms,
           COALESCE(SUM(CASE WHEN status = 'TRIAL' THEN 1 ELSE 0 END), 0) AS trialGyms,
           COALESCE(SUM(CASE WHEN status = 'SUSPENDED' THEN 1 ELSE 0 END), 0) AS suspendedGyms
         FROM tenants`
      ),
      queryOne<{ total: number }>("SELECT COUNT(*) AS total FROM members"),
      query<{ monthly_price: string; status: string }>(
        "SELECT monthly_price, status FROM platform_subscriptions WHERE status IN ('ACTIVE', 'TRIAL')"
      ),
      query<Record<string, unknown>>(
        `SELECT t.*,
                tb.primary_color, tb.logo_url,
                (SELECT COUNT(*) FROM members m WHERE m.tenant_id = t.id) AS member_count,
                (SELECT COUNT(*) FROM users u WHERE u.tenant_id = t.id) AS user_count
         FROM tenants t
         LEFT JOIN tenant_branding tb ON tb.tenant_id = t.id
         ORDER BY t.created_at DESC
         LIMIT 6`
      ),
      query<Record<string, unknown>>(
        `SELECT al.*, t.name AS tenant_name, t.slug AS tenant_slug,
                u.full_name AS user_full_name, u.email AS user_email
         FROM audit_logs al
         LEFT JOIN tenants t ON t.id = al.tenant_id
         LEFT JOIN users u ON u.id = al.user_id
         ORDER BY al.created_at DESC
         LIMIT 12`
      ),
    ]);

    const mrr = subscriptions.reduce((sum, sub) => {
      if (sub.status !== "ACTIVE") return sum;
      return sum + Number(sub.monthly_price);
    }, 0);

    const recentRegistrations = await Promise.all(
      recentTenants.map(async (t) => {
        const subs = await query(
          "SELECT * FROM platform_subscriptions WHERE tenant_id = ? ORDER BY created_at DESC LIMIT 1",
          [String(t.id)]
        );
        return {
          id: t.id,
          name: t.name,
          slug: t.slug,
          status: t.status,
          contact_email: t.contact_email,
          created_at: t.created_at,
          branding: { primary_color: t.primary_color, logo_url: t.logo_url },
          _count: {
            members: Number(t.member_count || 0),
            users: Number(t.user_count || 0),
          },
          platform_subscriptions: subs,
        };
      })
    );

    const recentActivity = recentActivityRows.map((row) => ({
      id: row.id,
      action: row.action,
      entity_type: row.entity_type,
      entity_id: row.entity_id,
      metadata: parseJson(row.metadata, null),
      created_at: row.created_at,
      tenant: row.tenant_name
        ? { name: row.tenant_name, slug: row.tenant_slug }
        : null,
      user: row.user_full_name
        ? { full_name: row.user_full_name, email: row.user_email }
        : null,
    }));

    return sendSuccess(res, {
      totalGyms: Number(counts?.totalGyms || 0),
      activeGyms: Number(counts?.activeGyms || 0),
      trialGyms: Number(counts?.trialGyms || 0),
      suspendedGyms: Number(counts?.suspendedGyms || 0),
      totalMembers: Number(memberCount?.total || 0),
      totalSubscriptions: subscriptions.length,
      monthlyRecurringRevenue: Number(mrr.toFixed(2)),
      recentRegistrations,
      recentActivity,
    });
  })
);

/**
 * GET /api/platform/tenants
 */
platformRouter.get(
  "/tenants",
  asyncHandler(async (req, res) => {
    const { page, limit, skip } = parsePagination(req.query);
    const search =
      typeof req.query.search === "string" ? req.query.search.trim() : "";
    const status =
      typeof req.query.status === "string" ? req.query.status.trim() : "";

    const conditions: string[] = [];
    const params: Array<string | number> = [];

    if (
      status &&
      ["ACTIVE", "TRIAL", "SUSPENDED", "INACTIVE"].includes(status)
    ) {
      conditions.push("t.status = ?");
      params.push(status);
    }
    if (search) {
      conditions.push(
        "(t.name LIKE ? OR t.slug LIKE ? OR t.contact_email LIKE ?)"
      );
      const like = `%${search}%`;
      params.push(like, like, like);
    }

    const whereSql = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";

    const [totalRow, tenantRows] = await Promise.all([
      queryOne<{ total: number }>(
        `SELECT COUNT(*) AS total FROM tenants t ${whereSql}`,
        params
      ),
      query<Record<string, unknown>>(
        `SELECT t.*,
                tb.gym_name AS b_gym_name, tb.primary_color AS b_primary_color, tb.logo_url AS b_logo_url,
                (SELECT COUNT(*) FROM members m WHERE m.tenant_id = t.id) AS member_count,
                (SELECT COUNT(*) FROM trainers tr WHERE tr.tenant_id = t.id) AS trainer_count,
                (SELECT COUNT(*) FROM users u WHERE u.tenant_id = t.id) AS user_count
         FROM tenants t
         LEFT JOIN tenant_branding tb ON tb.tenant_id = t.id
         ${whereSql}
         ORDER BY t.created_at DESC
         LIMIT ? OFFSET ?`,
        [...params, limit, skip]
      ),
    ]);

    const items = await Promise.all(
      tenantRows.map(async (t) => {
        const tenantId = String(t.id);
        const [domains, subs] = await Promise.all([
          query<Record<string, unknown>>(
            "SELECT * FROM tenant_domains WHERE tenant_id = ? ORDER BY is_primary DESC",
            [tenantId]
          ),
          query(
            "SELECT * FROM platform_subscriptions WHERE tenant_id = ? ORDER BY created_at DESC LIMIT 1",
            [tenantId]
          ),
        ]);
        return {
          id: t.id,
          name: t.name,
          slug: t.slug,
          status: t.status,
          contact_email: t.contact_email,
          contact_phone: t.contact_phone,
          timezone: t.timezone,
          currency: t.currency,
          created_at: t.created_at,
          updated_at: t.updated_at,
          branding: t.b_gym_name
            ? {
                gym_name: t.b_gym_name,
                primary_color: t.b_primary_color,
                logo_url: t.b_logo_url,
              }
            : null,
          domains: domains.map((d) => ({
            ...d,
            is_custom: toBool(d.is_custom),
            is_primary: toBool(d.is_primary),
            is_verified: toBool(d.is_verified),
          })),
          platform_subscriptions: subs,
          _count: {
            members: Number(t.member_count || 0),
            trainers: Number(t.trainer_count || 0),
            users: Number(t.user_count || 0),
          },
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
 * GET /api/platform/tenants/:id
 */
platformRouter.get(
  "/tenants/:id",
  validate({ params: idParamSchema }),
  asyncHandler(async (req, res) => {
    const id = req.params.id as string;
    const tenant = await queryOne<Record<string, unknown>>(
      "SELECT * FROM tenants WHERE id = ? LIMIT 1",
      [id]
    );
    if (!tenant) throw AppError.notFound("Tenant not found.");

    const [branding, domains, subscriptions, counts] = await Promise.all([
      queryOne("SELECT * FROM tenant_branding WHERE tenant_id = ? LIMIT 1", [id]),
      query<Record<string, unknown>>(
        "SELECT * FROM tenant_domains WHERE tenant_id = ?",
        [id]
      ),
      query(
        "SELECT * FROM platform_subscriptions WHERE tenant_id = ? ORDER BY created_at DESC",
        [id]
      ),
      queryOne<{
        members: number;
        trainers: number;
        users: number;
        payments: number;
      }>(
        `SELECT
           (SELECT COUNT(*) FROM members WHERE tenant_id = ?) AS members,
           (SELECT COUNT(*) FROM trainers WHERE tenant_id = ?) AS trainers,
           (SELECT COUNT(*) FROM users WHERE tenant_id = ?) AS users,
           (SELECT COUNT(*) FROM payments WHERE tenant_id = ?) AS payments`,
        [id, id, id, id]
      ),
    ]);

    return sendSuccess(res, {
      ...tenant,
      branding,
      domains: domains.map((d) => ({
        ...d,
        is_custom: toBool(d.is_custom),
        is_primary: toBool(d.is_primary),
        is_verified: toBool(d.is_verified),
      })),
      platform_subscriptions: subscriptions,
      _count: {
        members: Number(counts?.members || 0),
        trainers: Number(counts?.trainers || 0),
        users: Number(counts?.users || 0),
        payments: Number(counts?.payments || 0),
      },
    });
  })
);

/**
 * POST /api/platform/tenants
 */
platformRouter.post(
  "/tenants",
  validate({ body: createTenantSchema }),
  asyncHandler(async (req, res) => {
    const data = req.body;

    const existingSlug = await queryOne<{ id: string }>(
      "SELECT id FROM tenants WHERE slug = ? LIMIT 1",
      [data.slug]
    );
    if (existingSlug) throw AppError.conflict("Tenant slug already exists.");

    const existingEmail = await queryOne<{ id: string }>(
      "SELECT id FROM users WHERE email = ? LIMIT 1",
      [data.contactEmail]
    );
    if (existingEmail) throw AppError.conflict("Owner email is already in use.");

    const ownerRole = await queryOne<{ id: string }>(
      "SELECT id FROM roles WHERE code = 'GYM_OWNER' LIMIT 1"
    );
    if (!ownerRole) throw AppError.badRequest("System roles are not seeded.");

    const passwordHash = await hashPassword(data.ownerPassword);
    const periodEnd = new Date();
    periodEnd.setDate(periodEnd.getDate() + 30);
    const tenantId = newId();

    await withTransaction(async (conn) => {
      await execute(
        `INSERT INTO tenants (id, name, slug, status, contact_email, contact_phone, timezone, currency)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          tenantId,
          data.name,
          data.slug,
          data.status ?? "ACTIVE",
          data.contactEmail,
          data.contactPhone ?? null,
          data.timezone ?? "UTC",
          data.currency ?? "USD",
        ],
        conn
      );

      await execute(
        `INSERT INTO tenant_domains (id, tenant_id, domain, is_custom, is_primary, is_verified)
         VALUES (?, ?, ?, 0, 1, 1)`,
        [newId(), tenantId, `${data.slug}.${env.appBaseDomain}`],
        conn
      );

      if (data.customDomain) {
        await execute(
          `INSERT INTO tenant_domains (id, tenant_id, domain, is_custom, is_primary, is_verified)
           VALUES (?, ?, ?, 1, 0, 0)`,
          [newId(), tenantId, data.customDomain],
          conn
        );
      }

      await execute(
        `INSERT INTO tenant_branding
          (id, tenant_id, gym_name, primary_color, secondary_color, accent_color,
           background_color, surface_color, text_color, login_welcome_message,
           contact_email, phone_number)
         VALUES (?, ?, ?, ?, '#0f172a', ?, '#0b1120', '#111827', '#f8fafc', ?, ?, ?)`,
        [
          newId(),
          tenantId,
          data.name,
          data.primaryColor ?? "#2563eb",
          data.primaryColor ?? "#38bdf8",
          `Welcome to ${data.name}.`,
          data.contactEmail,
          data.contactPhone ?? null,
        ],
        conn
      );

      await execute(
        `INSERT INTO platform_subscriptions
          (id, tenant_id, plan_name, monthly_price, currency, billing_cycle, status, current_period_start, current_period_end)
         VALUES (?, ?, ?, ?, ?, 'MONTHLY', ?, ?, ?)`,
        [
          newId(),
          tenantId,
          data.planName ?? "Growth SaaS",
          data.monthlyPrice ?? 99,
          data.currency ?? "USD",
          data.status === "TRIAL" ? "TRIAL" : "ACTIVE",
          new Date(),
          periodEnd,
        ],
        conn
      );

      const ownerUserId = newId();
      await execute(
        `INSERT INTO users (id, tenant_id, email, password_hash, full_name, phone, status)
         VALUES (?, ?, ?, ?, ?, ?, 'ACTIVE')`,
        [
          ownerUserId,
          tenantId,
          data.contactEmail,
          passwordHash,
          data.ownerName,
          data.contactPhone ?? null,
        ],
        conn
      );

      await execute(
        "INSERT INTO user_roles (user_id, role_id) VALUES (?, ?)",
        [ownerUserId, ownerRole.id],
        conn
      );
    });

    const tenant = await queryOne<Record<string, unknown>>(
      "SELECT * FROM tenants WHERE id = ? LIMIT 1",
      [tenantId]
    );

    await logAudit({
      req,
      tenantId,
      action: "PLATFORM_TENANT_CREATED",
      entityType: "tenant",
      entityId: tenantId,
      metadata: { name: data.name, slug: data.slug },
    });

    return sendSuccess(res, tenant, "Gym tenant created successfully", 201);
  })
);

/**
 * PUT /api/platform/tenants/:id
 */
platformRouter.put(
  "/tenants/:id",
  validate({ params: idParamSchema, body: updateTenantSchema }),
  asyncHandler(async (req, res) => {
    const id = req.params.id as string;
    const fields: string[] = [];
    const params: Array<string | null> = [];

    if (req.body.name !== undefined) {
      fields.push("name = ?");
      params.push(req.body.name);
    }
    if (req.body.contactEmail !== undefined) {
      fields.push("contact_email = ?");
      params.push(req.body.contactEmail);
    }
    if (req.body.contactPhone !== undefined) {
      fields.push("contact_phone = ?");
      params.push(req.body.contactPhone);
    }
    if (req.body.timezone !== undefined) {
      fields.push("timezone = ?");
      params.push(req.body.timezone);
    }
    if (req.body.currency !== undefined) {
      fields.push("currency = ?");
      params.push(req.body.currency);
    }

    if (fields.length > 0) {
      await execute(
        `UPDATE tenants SET ${fields.join(", ")} WHERE id = ?`,
        [...params, id]
      );
    }

    const tenant = await queryOne("SELECT * FROM tenants WHERE id = ? LIMIT 1", [id]);
    if (!tenant) throw AppError.notFound("Tenant not found.");

    await logAudit({
      req,
      tenantId: id,
      action: "PLATFORM_TENANT_UPDATED",
      entityType: "tenant",
      entityId: id,
    });

    return sendSuccess(res, tenant, "Tenant updated successfully");
  })
);

/**
 * PATCH /api/platform/tenants/:id/status
 */
platformRouter.patch(
  "/tenants/:id/status",
  validate({ params: idParamSchema, body: updateStatusSchema }),
  asyncHandler(async (req, res) => {
    const id = req.params.id as string;
    const result = await execute("UPDATE tenants SET status = ? WHERE id = ?", [
      req.body.status,
      id,
    ]);
    if (result.affectedRows === 0) throw AppError.notFound("Tenant not found.");

    const tenant = await queryOne("SELECT * FROM tenants WHERE id = ? LIMIT 1", [id]);

    await logAudit({
      req,
      tenantId: id,
      action: "PLATFORM_TENANT_STATUS_CHANGED",
      entityType: "tenant",
      entityId: id,
      metadata: { status: req.body.status },
    });

    return sendSuccess(res, tenant, `Tenant status set to ${req.body.status}`);
  })
);

/**
 * POST /api/platform/tenants/:id/subscription
 */
platformRouter.post(
  "/tenants/:id/subscription",
  validate({ params: idParamSchema, body: upsertSubscriptionSchema }),
  asyncHandler(async (req, res) => {
    const tenantId = req.params.id as string;
    const tenant = await queryOne<{ id: string; currency: string }>(
      "SELECT id, currency FROM tenants WHERE id = ? LIMIT 1",
      [tenantId]
    );
    if (!tenant) throw AppError.notFound("Tenant not found.");

    const existing = await queryOne<{
      id: string;
      currency: string;
      billing_cycle: string;
      max_members: number;
      max_staff: number;
      notes: string | null;
    }>(
      "SELECT * FROM platform_subscriptions WHERE tenant_id = ? ORDER BY created_at DESC LIMIT 1",
      [tenantId]
    );

    const periodEnd = req.body.currentPeriodEnd
      ? new Date(req.body.currentPeriodEnd)
      : new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);

    let subId: string;
    if (existing) {
      subId = existing.id;
      await execute(
        `UPDATE platform_subscriptions
         SET plan_name = ?, monthly_price = ?, currency = ?, billing_cycle = ?,
             status = ?, max_members = ?, max_staff = ?, current_period_end = ?, notes = ?
         WHERE id = ?`,
        [
          req.body.planName,
          req.body.monthlyPrice,
          req.body.currency ?? existing.currency,
          req.body.billingCycle ?? existing.billing_cycle,
          req.body.status,
          req.body.maxMembers ?? existing.max_members,
          req.body.maxStaff ?? existing.max_staff,
          periodEnd,
          req.body.notes ?? existing.notes,
          subId,
        ]
      );
    } else {
      subId = newId();
      await execute(
        `INSERT INTO platform_subscriptions
          (id, tenant_id, plan_name, monthly_price, currency, billing_cycle, status, max_members, max_staff, current_period_start, current_period_end, notes)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          subId,
          tenantId,
          req.body.planName,
          req.body.monthlyPrice,
          req.body.currency ?? tenant.currency,
          req.body.billingCycle ?? "MONTHLY",
          req.body.status,
          req.body.maxMembers ?? 250,
          req.body.maxStaff ?? 25,
          new Date(),
          periodEnd,
          req.body.notes ?? null,
        ]
      );
    }

    const subscription = await queryOne(
      "SELECT * FROM platform_subscriptions WHERE id = ? LIMIT 1",
      [subId]
    );

    await logAudit({
      req,
      tenantId,
      action: "PLATFORM_SUBSCRIPTION_UPDATED",
      entityType: "platform_subscription",
      entityId: subId,
      metadata: { planName: req.body.planName, status: req.body.status },
    });

    return sendSuccess(res, subscription, "Subscription updated");
  })
);

/**
 * GET /api/platform/audit-logs
 */
platformRouter.get(
  "/audit-logs",
  asyncHandler(async (req, res) => {
    const { page, limit, skip } = parsePagination(req.query);
    const tenantId =
      typeof req.query.tenantId === "string" ? req.query.tenantId.trim() : "";

    const whereSql = tenantId ? "WHERE al.tenant_id = ?" : "";
    const params = tenantId ? [tenantId] : [];

    const [totalRow, rows] = await Promise.all([
      queryOne<{ total: number }>(
        `SELECT COUNT(*) AS total FROM audit_logs al ${whereSql}`,
        params
      ),
      query<Record<string, unknown>>(
        `SELECT al.*, t.name AS tenant_name, t.slug AS tenant_slug,
                u.full_name AS user_full_name, u.email AS user_email
         FROM audit_logs al
         LEFT JOIN tenants t ON t.id = al.tenant_id
         LEFT JOIN users u ON u.id = al.user_id
         ${whereSql}
         ORDER BY al.created_at DESC
         LIMIT ? OFFSET ?`,
        [...params, limit, skip]
      ),
    ]);

    const logs = rows.map((row) => ({
      id: row.id,
      tenant_id: row.tenant_id,
      user_id: row.user_id,
      action: row.action,
      entity_type: row.entity_type,
      entity_id: row.entity_id,
      metadata: parseJson(row.metadata, null),
      ip_address: row.ip_address,
      user_agent: row.user_agent,
      created_at: row.created_at,
      tenant: row.tenant_name
        ? { name: row.tenant_name, slug: row.tenant_slug }
        : null,
      user: row.user_full_name
        ? { full_name: row.user_full_name, email: row.user_email }
        : null,
    }));

    return sendSuccess(
      res,
      logs,
      undefined,
      200,
      buildPaginationMeta(Number(totalRow?.total || 0), page, limit)
    );
  })
);
