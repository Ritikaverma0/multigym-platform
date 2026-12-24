import type { Request } from "express";
import { execute, newId } from "../config/db";

interface AuditInput {
  req?: Request;
  tenantId?: string | null;
  userId?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  metadata?: Record<string, unknown>;
}

export async function logAudit(input: AuditInput): Promise<void> {
  try {
    const ip =
      input.req?.ip ||
      (typeof input.req?.headers["x-forwarded-for"] === "string"
        ? input.req.headers["x-forwarded-for"].split(",")[0].trim()
        : undefined);
    const userAgent =
      typeof input.req?.headers["user-agent"] === "string"
        ? input.req.headers["user-agent"].slice(0, 500)
        : undefined;

    await execute(
      `INSERT INTO audit_logs
        (id, tenant_id, user_id, action, entity_type, entity_id, metadata, ip_address, user_agent)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        newId(),
        input.tenantId ?? input.req?.tenantId ?? input.req?.user?.tenantId ?? null,
        input.userId ?? input.req?.user?.id ?? null,
        input.action,
        input.entityType,
        input.entityId ?? null,
        input.metadata ? JSON.stringify(input.metadata) : null,
        ip ?? null,
        userAgent ?? null,
      ]
    );
  } catch (err) {
    console.error("[AuditLog] Failed to write audit log:", err);
  }
}
