import { Router } from "express";
import { z } from "zod";
import {
  execute,
  newId,
  query,
  queryOne,
  toBool,
  withTransaction,
} from "../config/db";
import { env } from "../config/env";
import { AppError } from "../utils/AppError";
import { asyncHandler } from "../utils/asyncHandler";
import { sendSuccess } from "../utils/apiResponse";
import { authenticate, requirePermissions } from "../middleware/auth";
import { getRequiredTenantId, requireTenant } from "../middleware/tenant";
import { validate } from "../middleware/validate";
import { uploadImage } from "../middleware/upload";
import {
  hexColorSchema,
  idParamSchema,
  optionalUrlSchema,
} from "../validators/common";
import { PERMISSIONS } from "../config/permissions";
import { generateRandomToken } from "../utils/crypto";
import { logAudit } from "../services/audit.service";

export const brandingRouter = Router();

const updateBrandingSchema = z.object({
  gym_name: z.string().trim().min(2).max(120).optional(),
  logo_url: optionalUrlSchema,
  favicon_url: optionalUrlSchema,
  primary_color: hexColorSchema.optional(),
  secondary_color: hexColorSchema.optional(),
  accent_color: hexColorSchema.optional(),
  background_color: hexColorSchema.optional(),
  surface_color: hexColorSchema.optional(),
  text_color: hexColorSchema.optional(),
  login_background_url: optionalUrlSchema,
  login_welcome_message: z.string().trim().max(300).optional(),
  contact_email: z
    .string()
    .trim()
    .email()
    .optional()
    .nullable()
    .or(z.literal("")),
  phone_number: z.string().trim().max(40).optional().nullable(),
  address: z.string().trim().max(400).optional().nullable(),
  website_url: optionalUrlSchema,
});

const createDomainSchema = z.object({
  domain: z
    .string()
    .trim()
    .toLowerCase()
    .min(3)
    .max(255)
    .regex(
      /^[a-z0-9.-]+\.[a-z]{2,}$/,
      "Enter a valid domain name (e.g. www.fitzone.com)"
    ),
});

/**
 * GET /api/tenant/public-branding
 */
brandingRouter.get(
  "/public-branding",
  asyncHandler(async (req, res) => {
    const querySlug =
      typeof req.query.slug === "string"
        ? req.query.slug.trim().toLowerCase()
        : "";

    let tenant: { id: string; slug: string; status: string } | null = null;
    if (querySlug) {
      tenant = await queryOne(
        "SELECT id, slug, status FROM tenants WHERE slug = ? LIMIT 1",
        [querySlug]
      );
    } else if (req.resolvedTenant) {
      tenant = await queryOne(
        "SELECT id, slug, status FROM tenants WHERE id = ? LIMIT 1",
        [req.resolvedTenant.id]
      );
    }

    const branding = tenant
      ? await queryOne(
          "SELECT * FROM tenant_branding WHERE tenant_id = ? LIMIT 1",
          [tenant.id]
        )
      : null;

    if (!tenant || !branding) {
      return sendSuccess(res, {
        isDefault: true,
        tenantId: null,
        slug: null,
        status: "ACTIVE",
        branding: {
          gym_name: "MultiGym",
          logo_url: null,
          favicon_url: null,
          primary_color: "#2563eb",
          secondary_color: "#0f172a",
          accent_color: "#38bdf8",
          background_color: "#0b1120",
          surface_color: "#111827",
          text_color: "#f8fafc",
          login_background_url: null,
          login_welcome_message:
            "Sign in to your gym workspace or manage the MultiGym platform.",
          contact_email: "support@gymflex.com",
          phone_number: null,
          address: null,
          website_url: null,
        },
      });
    }

    return sendSuccess(res, {
      isDefault: false,
      tenantId: tenant.id,
      slug: tenant.slug,
      status: tenant.status,
      branding,
    });
  })
);

/**
 * GET /api/tenant/dev-tenants
 */
brandingRouter.get(
  "/dev-tenants",
  asyncHandler(async (_req, res) => {
    if (!env.isDev) {
      return sendSuccess(res, []);
    }
    const rows = await query<{
      slug: string;
      name: string;
      primary_color: string | null;
    }>(
      `SELECT t.slug, t.name, tb.primary_color
       FROM tenants t
       LEFT JOIN tenant_branding tb ON tb.tenant_id = t.id
       WHERE t.status IN ('ACTIVE', 'TRIAL')
       ORDER BY t.name ASC`
    );

    return sendSuccess(
      res,
      rows.map((r) => ({
        slug: r.slug,
        name: r.name,
        branding: r.primary_color ? { primary_color: r.primary_color } : null,
      }))
    );
  })
);

/**
 * GET /api/tenant/branding
 */
brandingRouter.get(
  "/branding",
  authenticate,
  requireTenant,
  asyncHandler(async (req, res) => {
    const tenantId = getRequiredTenantId(req);
    const tenant = await queryOne<{
      id: string;
      name: string;
      slug: string;
      timezone: string;
      currency: string;
    }>(
      "SELECT id, name, slug, timezone, currency FROM tenants WHERE id = ? LIMIT 1",
      [tenantId]
    );
    if (!tenant) throw AppError.notFound("Tenant not found.");

    const [branding, domains] = await Promise.all([
      queryOne("SELECT * FROM tenant_branding WHERE tenant_id = ? LIMIT 1", [
        tenantId,
      ]),
      query<Record<string, unknown>>(
        "SELECT * FROM tenant_domains WHERE tenant_id = ? ORDER BY is_primary DESC",
        [tenantId]
      ),
    ]);

    return sendSuccess(res, {
      tenantId: tenant.id,
      tenantName: tenant.name,
      slug: tenant.slug,
      timezone: tenant.timezone,
      currency: tenant.currency,
      branding,
      domains: domains.map((d) => ({
        ...d,
        is_custom: toBool(d.is_custom),
        is_primary: toBool(d.is_primary),
        is_verified: toBool(d.is_verified),
      })),
    });
  })
);

/**
 * PUT /api/tenant/branding
 */
brandingRouter.put(
  "/branding",
  authenticate,
  requireTenant,
  requirePermissions(PERMISSIONS.BRANDING_WRITE),
  validate({ body: updateBrandingSchema }),
  asyncHandler(async (req, res) => {
    const tenantId = getRequiredTenantId(req);
    const body = req.body;

    const existingTenant = await queryOne<{ id: string; name: string }>(
      "SELECT id, name FROM tenants WHERE id = ? LIMIT 1",
      [tenantId]
    );
    if (!existingTenant) throw AppError.notFound("Tenant not found.");

    const brandingId = await withTransaction(async (conn) => {
      if (body.gym_name) {
        await execute(
          "UPDATE tenants SET name = ? WHERE id = ?",
          [body.gym_name, tenantId],
          conn
        );
      }

      const existing = await queryOne<{ id: string }>(
        "SELECT id FROM tenant_branding WHERE tenant_id = ? LIMIT 1",
        [tenantId],
        conn
      );

      if (existing) {
        const sets: string[] = [];
        const params: Array<string | null> = [];
        const map: Array<[string, string | null | undefined, boolean]> = [
          ["gym_name", body.gym_name, false],
          ["logo_url", body.logo_url, true],
          ["favicon_url", body.favicon_url, true],
          ["primary_color", body.primary_color, false],
          ["secondary_color", body.secondary_color, false],
          ["accent_color", body.accent_color, false],
          ["background_color", body.background_color, false],
          ["surface_color", body.surface_color, false],
          ["text_color", body.text_color, false],
          ["login_background_url", body.login_background_url, true],
          ["login_welcome_message", body.login_welcome_message, false],
          ["contact_email", body.contact_email, true],
          ["phone_number", body.phone_number, true],
          ["address", body.address, true],
          ["website_url", body.website_url, true],
        ];

        for (const [col, val, emptyToNull] of map) {
          if (val !== undefined) {
            sets.push(`${col} = ?`);
            params.push(emptyToNull ? val || null : val);
          }
        }

        if (sets.length > 0) {
          await execute(
            `UPDATE tenant_branding SET ${sets.join(", ")} WHERE tenant_id = ?`,
            [...params, tenantId],
            conn
          );
        }
        return existing.id;
      }

      const id = newId();
      await execute(
        `INSERT INTO tenant_branding
          (id, tenant_id, gym_name, logo_url, favicon_url, primary_color, secondary_color,
           accent_color, background_color, surface_color, text_color, login_background_url,
           login_welcome_message, contact_email, phone_number, address, website_url)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          id,
          tenantId,
          body.gym_name || existingTenant.name,
          body.logo_url || null,
          body.favicon_url || null,
          body.primary_color || "#2563eb",
          body.secondary_color || "#0f172a",
          body.accent_color || "#38bdf8",
          body.background_color || "#0b1120",
          body.surface_color || "#111827",
          body.text_color || "#f8fafc",
          body.login_background_url || null,
          body.login_welcome_message || `Welcome to ${existingTenant.name}.`,
          body.contact_email || null,
          body.phone_number || null,
          body.address || null,
          body.website_url || null,
        ],
        conn
      );
      return id;
    });

    const branding = await queryOne(
      "SELECT * FROM tenant_branding WHERE id = ? LIMIT 1",
      [brandingId]
    );

    await logAudit({
      req,
      action: "BRANDING_UPDATED",
      entityType: "tenant_branding",
      entityId: brandingId,
    });

    return sendSuccess(res, branding, "Branding updated successfully");
  })
);

/**
 * POST /api/tenant/branding/upload
 */
brandingRouter.post(
  "/branding/upload",
  authenticate,
  requireTenant,
  requirePermissions(PERMISSIONS.BRANDING_WRITE),
  uploadImage.single("file"),
  asyncHandler(async (req, res) => {
    if (!req.file) {
      throw AppError.badRequest(
        "Please attach an image file under field 'file'."
      );
    }
    const url = `/uploads/${req.file.filename}`;
    return sendSuccess(
      res,
      { url, filename: req.file.filename },
      "File uploaded"
    );
  })
);

/**
 * PUT /api/tenant/settings
 */
brandingRouter.put(
  "/settings",
  authenticate,
  requireTenant,
  requirePermissions(PERMISSIONS.SETTINGS_WRITE),
  validate({
    body: z.object({
      name: z.string().trim().min(2).max(120).optional(),
      contact_email: z.string().trim().email().optional().nullable(),
      contact_phone: z.string().trim().max(40).optional().nullable(),
      timezone: z.string().trim().max(60).optional(),
      currency: z.string().trim().max(10).optional(),
    }),
  }),
  asyncHandler(async (req, res) => {
    const tenantId = getRequiredTenantId(req);
    const sets: string[] = [];
    const params: Array<string | null> = [];

    for (const key of [
      "name",
      "contact_email",
      "contact_phone",
      "timezone",
      "currency",
    ] as const) {
      if (req.body[key] !== undefined) {
        sets.push(`${key} = ?`);
        params.push(req.body[key]);
      }
    }

    if (sets.length > 0) {
      await execute(
        `UPDATE tenants SET ${sets.join(", ")} WHERE id = ?`,
        [...params, tenantId]
      );
    }

    const updated = await queryOne(
      "SELECT * FROM tenants WHERE id = ? LIMIT 1",
      [tenantId]
    );

    await logAudit({
      req,
      action: "TENANT_SETTINGS_UPDATED",
      entityType: "tenant",
      entityId: tenantId,
    });

    return sendSuccess(res, updated, "Business settings saved");
  })
);

/**
 * GET /api/tenant/domains
 */
brandingRouter.get(
  "/domains",
  authenticate,
  requireTenant,
  requirePermissions(PERMISSIONS.SETTINGS_READ),
  asyncHandler(async (req, res) => {
    const tenantId = getRequiredTenantId(req);
    const domains = await query<Record<string, unknown>>(
      "SELECT * FROM tenant_domains WHERE tenant_id = ? ORDER BY created_at ASC",
      [tenantId]
    );
    return sendSuccess(
      res,
      domains.map((d) => ({
        ...d,
        is_custom: toBool(d.is_custom),
        is_primary: toBool(d.is_primary),
        is_verified: toBool(d.is_verified),
      }))
    );
  })
);

/**
 * POST /api/tenant/domains
 */
brandingRouter.post(
  "/domains",
  authenticate,
  requireTenant,
  requirePermissions(PERMISSIONS.SETTINGS_WRITE),
  validate({ body: createDomainSchema }),
  asyncHandler(async (req, res) => {
    const tenantId = getRequiredTenantId(req);
    const { domain } = req.body;

    const existing = await queryOne<{ id: string }>(
      "SELECT id FROM tenant_domains WHERE domain = ? LIMIT 1",
      [domain]
    );
    if (existing) {
      throw AppError.conflict("This domain is already registered.");
    }

    const id = newId();
    const verificationToken = `gymflex-verify=${generateRandomToken(12)}`;
    await execute(
      `INSERT INTO tenant_domains (id, tenant_id, domain, is_custom, is_primary, is_verified, verification_token)
       VALUES (?, ?, ?, 1, 0, 0, ?)`,
      [id, tenantId, domain, verificationToken]
    );

    const created = await queryOne<Record<string, unknown>>(
      "SELECT * FROM tenant_domains WHERE id = ? LIMIT 1",
      [id]
    );

    await logAudit({
      req,
      action: "TENANT_DOMAIN_ADDED",
      entityType: "tenant_domain",
      entityId: id,
      metadata: { domain },
    });

    return sendSuccess(
      res,
      created
        ? {
            ...created,
            is_custom: toBool(created.is_custom),
            is_primary: toBool(created.is_primary),
            is_verified: toBool(created.is_verified),
          }
        : null,
      "Custom domain added (pending DNS verification)",
      201
    );
  })
);

/**
 * DELETE /api/tenant/domains/:id
 */
brandingRouter.delete(
  "/domains/:id",
  authenticate,
  requireTenant,
  requirePermissions(PERMISSIONS.SETTINGS_WRITE),
  validate({ params: idParamSchema }),
  asyncHandler(async (req, res) => {
    const tenantId = getRequiredTenantId(req);
    const id = req.params.id as string;

    const domain = await queryOne<{ id: string; is_primary: number }>(
      "SELECT id, is_primary FROM tenant_domains WHERE id = ? AND tenant_id = ? LIMIT 1",
      [id, tenantId]
    );
    if (!domain) throw AppError.notFound("Domain not found.");
    if (toBool(domain.is_primary)) {
      throw AppError.badRequest("Cannot remove the primary subdomain.");
    }

    await execute(
      "DELETE FROM tenant_domains WHERE id = ? AND tenant_id = ?",
      [id, tenantId]
    );
    return sendSuccess(res, null, "Domain removed");
  })
);
