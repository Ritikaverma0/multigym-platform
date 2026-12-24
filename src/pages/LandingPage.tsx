import { Link, Navigate } from "react-router-dom";
import {
  ArrowRight,
  BarChart3,
  Building2,
  Dumbbell,
  Palette,
  ShieldCheck,
  Users,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useTenantTheme } from "../context/TenantThemeContext";
import { Button } from "../components/ui/Button";
import { Card } from "../components/ui/Card";

const features = [
  {
    icon: Building2,
    title: "Multi-Tenant Isolation",
    desc: "Every gym operates inside a strictly isolated tenant boundary enforced on the backend.",
  },
  {
    icon: Palette,
    title: "Dynamic White-Labeling",
    desc: "Custom logos, favicons, brand palettes, login pages, subdomains, and live previews.",
  },
  {
    icon: Users,
    title: "Full Gym Operations",
    desc: "Members, plans, trainers, schedules, attendance check-ins, workouts, and billing.",
  },
  {
    icon: ShieldCheck,
    title: "Role-Based Access",
    desc: "Granular permissions for Super Admin, Owner, Admin, Trainer, Receptionist, and Member.",
  },
  {
    icon: BarChart3,
    title: "Real-Time Analytics",
    desc: "Revenue trends, attendance charts, expiration alerts, and downloadable CSV reports.",
  },
  {
    icon: Dumbbell,
    title: "AI Workout Planner",
    desc: "Integrated workout builder with optional OpenRouter AI program generation.",
  },
];

export default function LandingPage() {
  const { user, isLoading } = useAuth();
  const { branding } = useTenantTheme();

  if (!isLoading && user) {
    if (user.roles.includes("SUPER_ADMIN") && !user.tenantId) {
      return <Navigate to="/platform" replace />;
    }
    if (user.roles.length === 1 && user.roles[0] === "MEMBER") {
      return <Navigate to="/portal" replace />;
    }
    return <Navigate to="/dashboard" replace />;
  }

  return (
    <div className="min-h-screen bg-[var(--brand-bg)] text-[var(--brand-text)]">
      <header className="border-b border-[var(--brand-border)] bg-[var(--brand-bg)]/85 backdrop-blur-md sticky top-0 z-20">
        <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-[var(--brand-primary)] text-[var(--brand-primary-fg)] flex items-center justify-center">
              <Dumbbell className="w-4 h-4" />
            </div>
            <span className="font-bold text-base">{branding.gym_name}</span>
          </div>
          <div className="flex items-center gap-2">
            <Link to="/login">
              <Button variant="ghost" size="sm">Sign In</Button>
            </Link>
            <Link to="/register-gym">
              <Button size="sm">Launch Your Gym</Button>
            </Link>
          </div>
        </div>
      </header>

      <section className="relative py-24 px-6 overflow-hidden">
        <div
          className="absolute inset-0 pointer-events-none opacity-40"
          style={{
            background:
              "radial-gradient(circle at 50% 10%, var(--brand-primary), transparent 55%)",
          }}
        />
        <div className="relative max-w-4xl mx-auto text-center space-y-6">
          <span className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full text-xs font-medium bg-[var(--brand-surface)] border border-[var(--brand-border)] text-[var(--brand-accent)]">
            Multi-Tenant White-Label Gym SaaS
          </span>
          <h1 className="text-4xl md:text-6xl font-bold tracking-tight leading-tight">
            One Platform. Every Gym&apos;s{" "}
            <span className="text-[var(--brand-primary)]">Own Brand.</span>
          </h1>
          <p className="text-base md:text-lg text-[var(--brand-muted)] max-w-2xl mx-auto">
            Run independent fitness businesses with custom logos, colors, subdomains,
            RBAC security, member management, attendance, billing, and analytics.
          </p>
          <div className="flex flex-col sm:flex-row justify-center gap-3 pt-2">
            <Link to="/register-gym">
              <Button size="lg">
                Launch Your Gym <ArrowRight className="w-4 h-4" />
              </Button>
            </Link>
            <Link to="/login">
              <Button variant="secondary" size="lg">
                Sign In to Workspace
              </Button>
            </Link>
          </div>
        </div>
      </section>

      <section className="py-16 px-6 max-w-6xl mx-auto">
        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-5">
          {features.map((f) => (
            <Card key={f.title} className="hover:border-[var(--brand-primary)]/50 transition-colors">
              <div className="w-10 h-10 rounded-xl bg-[var(--brand-primary)]/15 text-[var(--brand-primary)] flex items-center justify-center mb-4">
                <f.icon className="w-5 h-5" />
              </div>
              <h3 className="font-semibold text-base mb-1.5">{f.title}</h3>
              <p className="text-sm text-[var(--brand-muted)]">{f.desc}</p>
            </Card>
          ))}
        </div>
      </section>
    </div>
  );
}
