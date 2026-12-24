import { Navigate, useLocation } from "react-router-dom";
import type { ReactNode } from "react";
import { useAuth } from "../../context/AuthContext";
import type { RoleCode } from "../../types/saas";
import { LoadingSpinner } from "./UI";

export function ProtectedRoute({ children }: { children: ReactNode }) {
  const { user, isLoading } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <LoadingSpinner label="Loading workspace..." />
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  return <>{children}</>;
}

export function RoleGuard({
  roles,
  children,
  fallback,
}: {
  roles: RoleCode[];
  children: ReactNode;
  fallback?: ReactNode;
}) {
  const { user } = useAuth();
  if (!user) return null;

  const allowed =
    user.roles.includes("SUPER_ADMIN") ||
    user.roles.some((r) => roles.includes(r));

  if (!allowed) {
    return (
      fallback ?? (
        <div className="p-8 rounded-2xl border bg-[var(--brand-surface)] text-center">
          <h2 className="text-lg font-semibold mb-1">Access Restricted</h2>
          <p className="text-sm text-[var(--brand-muted)]">
            Your role does not have permission to view this section.
          </p>
        </div>
      )
    );
  }

  return <>{children}</>;
}
