import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { ArrowRight, Dumbbell, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "../../context/AuthContext";
import { useTenantTheme } from "../../context/TenantThemeContext";
import { apiClient, resolveAssetUrl } from "../../services/api";
import { Button } from "../../components/ui/Button";
import { Input } from "../../components/ui/Input";
import type { ApiEnvelope } from "../../types/saas";

const loginSchema = z.object({
  email: z.string().email("Enter a valid email address"),
  password: z.string().min(1, "Password is required"),
});

type LoginForm = z.infer<typeof loginSchema>;

export default function LoginPage() {
  const { login } = useAuth();
  const { branding, activeSlug, selectDevTenant } = useTenantTheme();
  const navigate = useNavigate();
  const [devTenants, setDevTenants] = useState<
    Array<{ slug: string; name: string; branding?: { primary_color: string } | null }>
  >([]);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginForm>({ resolver: zodResolver(loginSchema) });

  useEffect(() => {
    if (!import.meta.env.DEV) return;
    apiClient
      .get<
        ApiEnvelope<
          Array<{ slug: string; name: string; branding?: { primary_color: string } | null }>
        >
      >("/tenant/dev-tenants")
      .then((res) => setDevTenants(res.data.data || []))
      .catch(() => setDevTenants([]));
  }, []);

  const onSubmit = async (values: LoginForm) => {
    try {
      const user = await login(values.email, values.password);
      toast.success(`Welcome back, ${user.fullName}`);
      if (user.roles.includes("SUPER_ADMIN") && !user.tenantId) {
        navigate("/platform", { replace: true });
      } else if (user.roles.length === 1 && user.roles[0] === "MEMBER") {
        navigate("/portal", { replace: true });
      } else {
        navigate("/dashboard", { replace: true });
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to sign in");
    }
  };

  const logoUrl = resolveAssetUrl(branding.logo_url);
  const bgUrl = resolveAssetUrl(branding.login_background_url);

  return (
    <div className="min-h-screen grid lg:grid-cols-2 bg-[var(--brand-bg)] text-[var(--brand-text)]">
      {/* Branded visual panel */}
      <div
        className="hidden lg:flex flex-col justify-between p-12 relative overflow-hidden border-r border-[var(--brand-border)]"
        style={{
          background: bgUrl
            ? `linear-gradient(to bottom right, rgba(9,13,22,0.75), rgba(9,13,22,0.9)), url(${bgUrl}) center/cover`
            : `radial-gradient(circle at 20% 20%, color-mix(in srgb, var(--brand-primary) 30%, transparent), transparent 60%), linear-gradient(160deg, var(--brand-secondary), var(--brand-bg))`,
        }}
      >
        <div className="flex items-center gap-3 relative z-10">
          {logoUrl ? (
            <img
              src={logoUrl}
              alt={branding.gym_name}
              className="w-11 h-11 rounded-2xl object-cover border border-white/15"
            />
          ) : (
            <div className="w-11 h-11 rounded-2xl bg-[var(--brand-primary)] text-[var(--brand-primary-fg)] flex items-center justify-center shadow-lg">
              <Dumbbell className="w-6 h-6" />
            </div>
          )}
          <div>
            <p className="font-bold text-lg tracking-tight">{branding.gym_name}</p>
            <p className="text-xs text-[var(--brand-muted)]">
              White-Label Gym Management Platform
            </p>
          </div>
        </div>

        <div className="relative z-10 max-w-md space-y-4">
          <h1 className="text-4xl font-bold leading-tight tracking-tight">
            {branding.gym_name}
          </h1>
          <p className="text-base text-[var(--brand-muted)] leading-relaxed">
            {branding.login_welcome_message}
          </p>
        </div>

        <div className="relative z-10 text-xs text-[var(--brand-muted)] flex items-center justify-between">
          <span>{branding.contact_email || "Powered by MultiGym"}</span>
          {branding.phone_number && <span>{branding.phone_number}</span>}
        </div>
      </div>

      {/* Login form panel */}
      <div className="flex items-center justify-center p-6 md:p-10">
        <div className="w-full max-w-md space-y-6">
          <div className="lg:hidden flex items-center gap-3 mb-4">
            <div className="w-10 h-10 rounded-xl bg-[var(--brand-primary)] text-[var(--brand-primary-fg)] flex items-center justify-center">
              <Dumbbell className="w-5 h-5" />
            </div>
            <span className="font-bold text-lg">{branding.gym_name}</span>
          </div>

          <div>
            <h2 className="text-2xl font-bold tracking-tight">Sign in</h2>
            <p className="text-sm text-[var(--brand-muted)] mt-1">
              Access your {branding.gym_name} dashboard or member portal.
            </p>
          </div>

          {/* Safe Dev-Only Tenant Selector */}
          {import.meta.env.DEV && devTenants.length > 0 && (
            <div className="p-3 rounded-xl border border-[var(--brand-border)] bg-[var(--brand-surface)] flex items-center justify-between gap-3">
              <span className="text-xs text-[var(--brand-muted)] whitespace-nowrap">
                Dev Brand Preview:
              </span>
              <select
                value={activeSlug}
                onChange={(e) => selectDevTenant(e.target.value)}
                className="flex-1 bg-[var(--brand-bg)] border border-[var(--brand-border)] rounded-lg px-2.5 py-1.5 text-xs text-[var(--brand-text)]"
              >
                <option value="">MultiGym (Platform Default)</option>
                {devTenants.map((t) => (
                  <option key={t.slug} value={t.slug}>
                    {t.name} ({t.slug})
                  </option>
                ))}
              </select>
            </div>
          )}

          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
            <Input
              id="email"
              type="email"
              label="Email Address"
              placeholder="you@gym.com"
              error={errors.email?.message}
              {...register("email")}
            />

            <Input
              id="password"
              type="password"
              label="Password"
              placeholder="••••••••"
              error={errors.password?.message}
              {...register("password")}
            />

            <div className="flex items-center justify-end">
              <Link
                to="/forgot-password"
                className="text-xs font-medium text-[var(--brand-primary)] hover:underline"
              >
                Forgot password?
              </Link>
            </div>

            <Button type="submit" size="lg" className="w-full" disabled={isSubmitting}>
              {isSubmitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" /> Signing in...
                </>
              ) : (
                <>
                  Sign In <ArrowRight className="w-4 h-4" />
                </>
              )}
            </Button>
          </form>

          <div className="pt-4 border-t border-[var(--brand-border)] text-center text-sm text-[var(--brand-muted)] space-y-2">
            <p>
              Own a gym?{" "}
              <Link
                to="/register-gym"
                className="text-[var(--brand-primary)] font-medium hover:underline"
              >
                Create workspace
              </Link>
            </p>
            <Link
              to="/"
              className="inline-block text-xs hover:text-[var(--brand-text)]"
            >
              ← Back to home
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
