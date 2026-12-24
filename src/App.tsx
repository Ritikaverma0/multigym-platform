import { BrowserRouter, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "sonner";
import { TenantThemeProvider } from "./context/TenantThemeContext";
import AuthProvider from "./context/AuthContext";
import { ProtectedRoute, RoleGuard } from "./components/common/ProtectedRoute";
import { AppShell } from "./components/layout/AppShell";
import LandingPage from "./pages/LandingPage";
import LoginPage from "./pages/auth/LoginPage";
import RegisterGymPage from "./pages/auth/RegisterGymPage";
import ForgotPasswordPage from "./pages/auth/ForgotPasswordPage";
import PlatformDashboard from "./pages/super-admin/PlatformDashboard";
import PlatformTenants from "./pages/super-admin/PlatformTenants";
import GymDashboard from "./pages/gym-admin/GymDashboard";
import MembersPage from "./pages/members/MembersPage";
import MemberDetailPage from "./pages/members/MemberDetailPage";
import MembershipsPage from "./pages/memberships/MembershipsPage";
import TrainersPage from "./pages/trainers/TrainersPage";
import AttendancePage from "./pages/attendance/AttendancePage";
import PaymentsPage from "./pages/payments/PaymentsPage";
import WorkoutsPage from "./pages/workouts/WorkoutsPage";
import ReportsPage from "./pages/reports/ReportsPage";
import BrandingSettings from "./pages/settings/BrandingSettings";
import BusinessSettings from "./pages/settings/BusinessSettings";
import MemberPortalPage from "./pages/portal/MemberPortalPage";
import AccountSettings from "./pages/settings/AccountSettings";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      refetchOnWindowFocus: false,
      retry: 1,
    },
  },
});

function ShellRoute({ children }: { children: React.ReactNode }) {
  return (
    <ProtectedRoute>
      <AppShell>{children}</AppShell>
    </ProtectedRoute>
  );
}

function RouteTransition({ children }: { children: React.ReactNode }) {
  const location = useLocation();
  return (
    <div key={location.pathname} className="route-enter">
      {children}
    </div>
  );
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TenantThemeProvider>
        <AuthProvider>
          <BrowserRouter>
            <RouteTransition>
            <Routes>
              {/* Public Routes */}
              <Route path="/" element={<LandingPage />} />
              <Route path="/login" element={<LoginPage />} />
              <Route path="/auth/sign-in" element={<Navigate to="/login" replace />} />
              <Route path="/register-gym" element={<RegisterGymPage />} />
              <Route path="/auth/sign-up" element={<Navigate to="/register-gym" replace />} />
              <Route path="/forgot-password" element={<ForgotPasswordPage />} />
              <Route
                path="/settings/account"
                element={
                  <ShellRoute>
                    <AccountSettings />
                  </ShellRoute>
                }
              />

              {/* Super Admin Platform Routes */}
              <Route
                path="/platform"
                element={
                  <ShellRoute>
                    <RoleGuard roles={["SUPER_ADMIN"]}>
                      <PlatformDashboard />
                    </RoleGuard>
                  </ShellRoute>
                }
              />
              <Route
                path="/platform/tenants"
                element={
                  <ShellRoute>
                    <RoleGuard roles={["SUPER_ADMIN"]}>
                      <PlatformTenants />
                    </RoleGuard>
                  </ShellRoute>
                }
              />

              {/* Gym Operations Routes */}
              <Route
                path="/dashboard"
                element={
                  <ShellRoute>
                    <RoleGuard roles={["GYM_OWNER", "GYM_ADMIN", "TRAINER", "RECEPTIONIST"]}>
                      <GymDashboard />
                    </RoleGuard>
                  </ShellRoute>
                }
              />
              <Route
                path="/members"
                element={
                  <ShellRoute>
                    <RoleGuard roles={["GYM_OWNER", "GYM_ADMIN", "TRAINER", "RECEPTIONIST"]}>
                      <MembersPage />
                    </RoleGuard>
                  </ShellRoute>
                }
              />
              <Route
                path="/members/:id"
                element={
                  <ShellRoute>
                    <RoleGuard roles={["GYM_OWNER", "GYM_ADMIN", "TRAINER", "RECEPTIONIST"]}>
                      <MemberDetailPage />
                    </RoleGuard>
                  </ShellRoute>
                }
              />
              <Route
                path="/memberships"
                element={
                  <ShellRoute>
                    <RoleGuard roles={["GYM_OWNER", "GYM_ADMIN", "RECEPTIONIST"]}>
                      <MembershipsPage />
                    </RoleGuard>
                  </ShellRoute>
                }
              />
              <Route
                path="/trainers"
                element={
                  <ShellRoute>
                    <RoleGuard roles={["GYM_OWNER", "GYM_ADMIN", "TRAINER"]}>
                      <TrainersPage />
                    </RoleGuard>
                  </ShellRoute>
                }
              />
              <Route
                path="/attendance"
                element={
                  <ShellRoute>
                    <RoleGuard roles={["GYM_OWNER", "GYM_ADMIN", "RECEPTIONIST", "TRAINER"]}>
                      <AttendancePage />
                    </RoleGuard>
                  </ShellRoute>
                }
              />
              <Route
                path="/payments"
                element={
                  <ShellRoute>
                    <RoleGuard roles={["GYM_OWNER", "GYM_ADMIN", "RECEPTIONIST"]}>
                      <PaymentsPage />
                    </RoleGuard>
                  </ShellRoute>
                }
              />
              <Route
                path="/workouts"
                element={
                  <ShellRoute>
                    <WorkoutsPage />
                  </ShellRoute>
                }
              />
              <Route
                path="/reports"
                element={
                  <ShellRoute>
                    <RoleGuard roles={["GYM_OWNER", "GYM_ADMIN"]}>
                      <ReportsPage />
                    </RoleGuard>
                  </ShellRoute>
                }
              />
              <Route
                path="/settings/branding"
                element={
                  <ShellRoute>
                    <RoleGuard roles={["GYM_OWNER"]}>
                      <BrandingSettings />
                    </RoleGuard>
                  </ShellRoute>
                }
              />
              <Route
                path="/settings/business"
                element={
                  <ShellRoute>
                    <RoleGuard roles={["GYM_OWNER", "GYM_ADMIN"]}>
                      <BusinessSettings />
                    </RoleGuard>
                  </ShellRoute>
                }
              />

              {/* Member Portal */}
              <Route
                path="/portal"
                element={
                  <ShellRoute>
                    <MemberPortalPage />
                  </ShellRoute>
                }
              />

              {/* Fallback */}
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
            </RouteTransition>
            <Toaster richColors position="top-right" />
          </BrowserRouter>
        </AuthProvider>
      </TenantThemeProvider>
    </QueryClientProvider>
  );
}
