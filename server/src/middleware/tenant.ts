import type { Request, Response, NextFunction } from "express";
import { queryOne } from "../config/db";
import { env } from "../config/env";
import { AppError } from "../utils/AppError";

function normalizeHost(rawHost: string | undefined): string | null {
  if (!rawHost) return null;
  const host = rawHost.split(":")[0].trim().toLowerCase().replace(/\.$/, "");
  if (!host) return null;
  return host;
}

function isLocalhostHost(host: string): boolean {
  return host === "localhost" || host === "127.0.0.1" || host === "::1";
}

function extractSubdomain(host: string, baseDomain: string): string | null {
  if (host.endsWith(".localhost")) {
    const sub = host.slice(0, -".localhost".length);
    return sub && sub !== "www" && !sub.includes(".") ? sub : null;
  }
  if (baseDomain && host.endsWith(`.${baseDomain}`)) {
    const sub = host.slice(0, -(baseDomain.length + 1));
    return sub && sub !== "www" && !sub.includes(".") ? sub : null;
  }
  return null;
}

interface TenantRow {
  id: string;
  name: string;
  slug: string;
  status: string;
}

/**
 * Resolves tenant context from validated hostname (subdomain or custom domain).
 * In development only, allows explicit `x-tenant-slug` header for local testing
 * without needing `/etc/hosts` changes.
 */
export async function resolveTenantByHost(
  req: Request,
  _res: Response,
  next: NextFunction
) {
  try {
    const forwardedHost = req.headers["x-forwarded-host"];
    const rawHost =
      typeof forwardedHost === "string"
        ? forwardedHost.split(",")[0]
        : req.headers.host;
    const host = normalizeHost(rawHost);

    // 1. Exact domain / custom domain match in tenant_domains
    if (host && !isLocalhostHost(host)) {
      const domainRecord = await queryOne<TenantRow>(
        `SELECT t.id, t.name, t.slug, t.status
         FROM tenant_domains td
         INNER JOIN tenants t ON t.id = td.tenant_id
         WHERE td.domain = ?
         LIMIT 1`,
        [host]
      );

      if (domainRecord) {
        req.resolvedTenant = {
          ...domainRecord,
          source: "host",
        };
        return next();
      }

      // 2. Subdomain matching tenant slug
      const sub = extractSubdomain(host, env.appBaseDomain);
      if (sub) {
        const tenant = await queryOne<TenantRow>(
          "SELECT id, name, slug, status FROM tenants WHERE slug = ? LIMIT 1",
          [sub]
        );
        if (tenant) {
          req.resolvedTenant = {
            ...tenant,
            source: "host",
          };
          return next();
        }
      }
    }

    // 3. Development-only safe tenant selector via header
    if (env.isDev) {
      const devSlug = req.headers["x-tenant-slug"];
      if (typeof devSlug === "string" && devSlug.trim().length > 0) {
        const tenant = await queryOne<TenantRow>(
          "SELECT id, name, slug, status FROM tenants WHERE slug = ? LIMIT 1",
          [devSlug.trim().toLowerCase()]
        );
        if (tenant) {
          req.resolvedTenant = {
            ...tenant,
            source: "dev-header",
          };
          return next();
        }
      }
    }

    next();
  } catch (err) {
    next(err);
  }
}

/**
 * Ensures the request operates within a verified, authorized tenant boundary.
 * NEVER trusts a frontend-supplied tenantId unless the authenticated user is SUPER_ADMIN.
 */
export function requireTenant(req: Request, _res: Response, next: NextFunction) {
  if (!req.user) {
    return next(AppError.unauthorized());
  }

  const isSuperAdmin = req.user.roles.includes("SUPER_ADMIN");

  if (isSuperAdmin) {
    const override =
      (typeof req.headers["x-tenant-id"] === "string"
        ? req.headers["x-tenant-id"].trim()
        : undefined) ||
      (typeof req.query.tenantId === "string"
        ? req.query.tenantId.trim()
        : undefined) ||
      req.resolvedTenant?.id ||
      req.user.tenantId;

    if (!override) {
      return next(
        AppError.badRequest(
          "A target tenant ID is required for this operation."
        )
      );
    }

    req.tenantId = override;
    return next();
  }

  if (!req.user.tenantId) {
    return next(
      AppError.forbidden("User is not associated with any active gym tenant.")
    );
  }

  const headerTenantId =
    typeof req.headers["x-tenant-id"] === "string"
      ? req.headers["x-tenant-id"].trim()
      : undefined;
  const queryTenantId =
    typeof req.query.tenantId === "string"
      ? req.query.tenantId.trim()
      : undefined;
  const bodyTenantId =
    req.body &&
    typeof req.body === "object" &&
    typeof req.body.tenantId === "string"
      ? req.body.tenantId.trim()
      : undefined;

  for (const supplied of [headerTenantId, queryTenantId, bodyTenantId]) {
    if (supplied && supplied !== req.user.tenantId) {
      return next(
        AppError.forbidden("Cross-tenant access is strictly prohibited.")
      );
    }
  }

  if (
    req.resolvedTenant &&
    req.resolvedTenant.source === "host" &&
    req.resolvedTenant.id !== req.user.tenantId
  ) {
    return next(
      AppError.forbidden("Your account does not belong to this gym domain.")
    );
  }

  req.tenantId = req.user.tenantId;
  return next();
}

export function getRequiredTenantId(req: Request): string {
  if (!req.tenantId) {
    throw AppError.forbidden("Tenant context is missing.");
  }
  return req.tenantId;
}
