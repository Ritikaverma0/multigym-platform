import { query, queryOne, type DbExecutor, pool } from "../config/db";
import type { PermissionCode, RoleCodeType } from "../config/permissions";

export interface AuthUserResponse {
  id: string;
  email: string;
  fullName: string;
  phone: string | null;
  avatarUrl: string | null;
  status: string;
  tenantId: string | null;
  roles: RoleCodeType[];
  permissions: PermissionCode[];
  memberId: string | null;
  trainerId: string | null;
  tenant: {
    id: string;
    name: string;
    slug: string;
    status: string;
    currency: string;
    timezone: string;
    branding: Record<string, unknown> | null;
  } | null;
}

export async function getFullAuthUserById(
  userId: string,
  executor: DbExecutor = pool
): Promise<AuthUserResponse | null> {
  const user = await queryOne<{
    id: string;
    email: string;
    full_name: string;
    phone: string | null;
    avatar_url: string | null;
    tenant_id: string | null;
    status: string;
    member_id: string | null;
    trainer_id: string | null;
  }>(
    `SELECT u.id, u.email, u.full_name, u.phone, u.avatar_url, u.tenant_id, u.status,
            m.id AS member_id,
            tr.id AS trainer_id
     FROM users u
     LEFT JOIN members m ON m.user_id = u.id
     LEFT JOIN trainers tr ON tr.user_id = u.id
     WHERE u.id = ?
     LIMIT 1`,
    [userId],
    executor
  );

  if (!user) return null;

  const [roleRows, permRows, tenantRow, brandingRow] = await Promise.all([
    query<{ code: string }>(
      `SELECT r.code
       FROM user_roles ur
       INNER JOIN roles r ON r.id = ur.role_id
       WHERE ur.user_id = ?`,
      [user.id],
      executor
    ),
    query<{ code: string }>(
      `SELECT DISTINCT p.code
       FROM user_roles ur
       INNER JOIN role_permissions rp ON rp.role_id = ur.role_id
       INNER JOIN permissions p ON p.id = rp.permission_id
       WHERE ur.user_id = ?`,
      [user.id],
      executor
    ),
    user.tenant_id
      ? queryOne<{
          id: string;
          name: string;
          slug: string;
          status: string;
          currency: string;
          timezone: string;
        }>(
          "SELECT id, name, slug, status, currency, timezone FROM tenants WHERE id = ? LIMIT 1",
          [user.tenant_id],
          executor
        )
      : Promise.resolve(null),
    user.tenant_id
      ? queryOne<Record<string, unknown>>(
          "SELECT * FROM tenant_branding WHERE tenant_id = ? LIMIT 1",
          [user.tenant_id],
          executor
        )
      : Promise.resolve(null),
  ]);

  return {
    id: user.id,
    email: user.email,
    fullName: user.full_name,
    phone: user.phone,
    avatarUrl: user.avatar_url,
    status: user.status,
    tenantId: user.tenant_id,
    roles: roleRows.map((r) => r.code as RoleCodeType),
    permissions: permRows.map((p) => p.code as PermissionCode),
    memberId: user.member_id ?? null,
    trainerId: user.trainer_id ?? null,
    tenant: tenantRow
      ? {
          id: tenantRow.id,
          name: tenantRow.name,
          slug: tenantRow.slug,
          status: tenantRow.status,
          currency: tenantRow.currency,
          timezone: tenantRow.timezone,
          branding: brandingRow,
        }
      : null,
  };
}
