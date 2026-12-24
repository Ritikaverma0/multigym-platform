import type { PermissionCode, RoleCodeType } from "../config/permissions";

export interface AuthenticatedUser {
  id: string;
  email: string;
  fullName: string;
  tenantId: string | null;
  roles: RoleCodeType[];
  permissions: PermissionCode[];
  jti: string;
  memberId?: string | null;
  trainerId?: string | null;
}

export interface ResolvedTenant {
  id: string;
  name: string;
  slug: string;
  status: string;
  source: "host" | "dev-header" | "auth";
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthenticatedUser;
      resolvedTenant?: ResolvedTenant;
      tenantId?: string | null;
    }
  }
}

export {};
