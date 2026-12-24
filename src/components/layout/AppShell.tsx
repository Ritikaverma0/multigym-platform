import { useState, type ReactNode } from "react";
import { NavLink, useNavigate } from "react-router-dom";
import {
  BarChart3,
  Building2,
  ClipboardCheck,
  CreditCard,
  Dumbbell,
  IdCard,
  LayoutDashboard,
  LogOut,
  Menu,
  Palette,
  Settings,
  ShieldCheck,
  UserCheck,
  UserRound,
  Users,
  X,
} from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import { useTenantTheme } from "../../context/TenantThemeContext";
import { resolveAssetUrl } from "../../services/api";
import { Badge } from "../common/UI";

interface NavItem {
  to: string;
  label: string;
  icon: ReactNode;
  permission?: string;
  roles?: string[];
}

export function AppShell({ children }: { children: ReactNode }) {
  const { user, logout, hasRole, hasPermission } = useAuth();
  const { branding } = useTenantTheme();
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const isSuperAdmin = hasRole("SUPER_ADMIN");
  const isMemberOnly = user?.roles.length === 1 && user.roles[0] === "MEMBER";

  const platformNav: NavItem[] = isSuperAdmin
    ? [
        { to: "/platform", label: "Platform Overview", icon: <ShieldCheck className="w-4 h-4" /> },
        { to: "/platform/tenants", label: "Gyms & Tenants", icon: <Building2 className="w-4 h-4" /> },
      ]
    : [];

  const memberNav: NavItem[] = isMemberOnly
    ? [
        { to: "/portal", label: "My Portal", icon: <LayoutDashboard className="w-4 h-4" /> },
        { to: "/workouts", label: "My Workouts", icon: <Dumbbell className="w-4 h-4" /> },
      ]
    : [];

  const gymNav: NavItem[] = !isMemberOnly
    ? [
        { to: "/dashboard", label: "Dashboard", icon: <LayoutDashboard className="w-4 h-4" />, permission: "dashboard:read" },
        { to: "/members", label: "Members", icon: <Users className="w-4 h-4" />, permission: "members:read" },
        { to: "/memberships", label: "Memberships", icon: <IdCard className="w-4 h-4" />, permission: "memberships:read" },
        { to: "/trainers", label: "Trainers", icon: <UserCheck className="w-4 h-4" />, permission: "trainers:read" },
        { to: "/attendance", label: "Attendance", icon: <ClipboardCheck className="w-4 h-4" />, permission: "attendance:read" },
        { to: "/payments", label: "Payments & Invoices", icon: <CreditCard className="w-4 h-4" />, permission: "payments:read" },
        { to: "/workouts", label: "Workouts & AI Plans", icon: <Dumbbell className="w-4 h-4" />, permission: "workouts:read" },
        { to: "/reports", label: "Reports", icon: <BarChart3 className="w-4 h-4" />, permission: "reports:read" },
        { to: "/settings/branding", label: "White-Label Branding", icon: <Palette className="w-4 h-4" />, permission: "branding:write" },
        { to: "/settings/business", label: "Business & Domains", icon: <Settings className="w-4 h-4" />, permission: "settings:read" },
      ].filter((item) => !item.permission || hasPermission(item.permission))
    : [];

  const showGymNav = user?.tenantId || !isSuperAdmin;
  const navSections = [
    ...(platformNav.length ? [{ title: "SaaS Platform", items: platformNav }] : []),
    ...(memberNav.length ? [{ title: "Member Portal", items: memberNav }] : []),
    ...(user
      ? [{
          title: "Personal",
          items: [{ to: "/settings/account", label: "My Account", icon: <UserRound className="w-4 h-4" /> }],
        }]
      : []),
    ...(showGymNav && gymNav.length ? [{ title: "Gym Operations", items: gymNav }] : []),
  ];

  const logoUrl = resolveAssetUrl(branding.logo_url);

  const handleLogout = async () => {
    await logout();
    navigate("/login");
  };

  const renderSidebarContent = () => (
    <div className="flex flex-col h-full">
      {/* Brand Header */}
      <div className="h-16 px-5 flex items-center justify-between border-b border-[var(--brand-border)] shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          {logoUrl ? (
            <img
              src={logoUrl}
              alt={branding.gym_name}
              className="w-9 h-9 rounded-xl object-cover border border-[var(--brand-border)] shrink-0"
            />
          ) : (
            <div className="w-9 h-9 rounded-xl bg-[var(--brand-primary)] text-[var(--brand-primary-fg)] flex items-center justify-center shrink-0">
              <Dumbbell className="w-5 h-5" />
            </div>
          )}
          <div className="min-w-0">
            <p className="font-bold text-sm leading-tight truncate">
              {branding.gym_name}
            </p>
            <p className="text-[11px] text-[var(--brand-muted)] truncate">
              {isSuperAdmin && !user?.tenant ? "Platform Admin" : user?.tenant?.slug ? `${user.tenant.slug}.gymflex.com` : "Workspace"}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setSidebarOpen(false)}
          className="lg:hidden p-1.5 rounded-lg text-[var(--brand-muted)] hover:bg-[var(--brand-surface-hover)]"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Navigation */}
      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-6">
        {navSections.map((section) => (
          <div key={section.title}>
            <p className="px-3 mb-2 text-[10px] font-semibold uppercase tracking-widest text-[var(--brand-muted)]">
              {section.title}
            </p>
            <div className="space-y-1">
              {section.items.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.to === "/platform"}
                  onClick={() => setSidebarOpen(false)}
                  className={({ isActive }) =>
                    `flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-colors ${
                      isActive
                        ? "bg-[var(--brand-primary)] text-[var(--brand-primary-fg)] shadow-sm"
                        : "text-[var(--brand-muted)] hover:text-[var(--brand-text)] hover:bg-[var(--brand-surface-hover)]"
                    }`
                  }
                >
                  {item.icon}
                  <span className="truncate">{item.label}</span>
                </NavLink>
              ))}
            </div>
          </div>
        ))}
      </nav>

      {/* Footer user summary */}
      <div className="p-3 border-t border-[var(--brand-border)] shrink-0">
        <div className="p-2.5 rounded-xl bg-[var(--brand-bg)] border border-[var(--brand-border)] flex items-center justify-between gap-2">
          {user?.avatarUrl ? (
            <img
              src={resolveAssetUrl(user.avatarUrl) || undefined}
              alt=""
              className="w-9 h-9 rounded-full object-cover shrink-0"
            />
          ) : (
            <div className="w-9 h-9 rounded-full bg-[var(--brand-primary)]/20 text-[var(--brand-primary)] flex items-center justify-center text-xs font-semibold shrink-0">
              {user?.fullName.split(" ").map((part) => part[0]).slice(0, 2).join("").toUpperCase()}
            </div>
          )}
          <div className="min-w-0">
            <p className="text-sm font-medium truncate">{user?.fullName}</p>
            <p className="text-[11px] text-[var(--brand-muted)] truncate">
              {user?.roles[0]?.replace("_", " ")}
            </p>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            title="Sign out"
            className="p-2 rounded-lg text-[var(--brand-muted)] hover:text-red-400 hover:bg-red-500/10 transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[var(--brand-bg)] text-[var(--brand-text)]">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 bg-[var(--brand-surface)] border-r border-[var(--brand-border)] z-30">
        {renderSidebarContent()}
      </aside>

      {/* Mobile Drawer */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-sm"
            onClick={() => setSidebarOpen(false)}
          />
          <aside className="relative w-72 max-w-[85vw] bg-[var(--brand-surface)] border-r border-[var(--brand-border)] z-50 h-full">
            {renderSidebarContent()}
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        <header className="h-16 sticky top-0 z-20 bg-[var(--brand-bg)]/85 backdrop-blur-md border-b border-[var(--brand-border)] px-4 md:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-2 rounded-xl border border-[var(--brand-border)] bg-[var(--brand-surface)] text-[var(--brand-text)]"
            >
              <Menu className="w-5 h-5" />
            </button>
            <span className="font-semibold text-sm truncate hidden sm:block">
              {branding.gym_name}
            </span>
            {user?.tenant && (
              <Badge tone="info">{user.tenant.status}</Badge>
            )}
          </div>
          <div className="flex items-center gap-3">
            <span className="text-xs text-[var(--brand-muted)] hidden md:inline">
              {user?.email}
            </span>
            <Badge tone="neutral">
              {user?.roles[0]?.replace("_", " ") || "USER"}
            </Badge>
          </div>
        </header>

        <main className="flex-1 p-4 md:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
