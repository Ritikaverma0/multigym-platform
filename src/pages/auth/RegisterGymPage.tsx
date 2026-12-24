import { Link, useNavigate } from "react-router-dom";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { ArrowRight, Building2, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "../../context/AuthContext";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { Input } from "../../components/ui/Input";

const schema = z.object({
  gymName: z.string().min(2, "Gym name is required"),
  slug: z
    .string()
    .min(2)
    .max(50)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Lowercase letters, numbers, and hyphens only"),
  ownerName: z.string().min(2, "Owner name is required"),
  email: z.string().email("Valid email required"),
  phone: z.string().optional(),
  password: z.string().min(8, "Password must be at least 8 characters"),
  primaryColor: z.string().regex(/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/),
});

type FormValues = z.infer<typeof schema>;

export default function RegisterGymPage() {
  const { registerGym } = useAuth();
  const navigate = useNavigate();

  const {
    register,
    handleSubmit,
    watch,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { primaryColor: "#2563eb" },
  });

  const slugValue = watch("slug") || "your-gym";
  const colorValue = watch("primaryColor") || "#2563eb";

  const onSubmit = async (values: FormValues) => {
    try {
      await registerGym(values);
      toast.success("Your gym workspace is live!");
      navigate("/dashboard", { replace: true });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Registration failed");
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-6 bg-[var(--brand-bg)]">
      <div className="w-full max-w-xl">
        <div className="text-center mb-6">
          <div className="w-12 h-12 rounded-2xl bg-[var(--brand-primary)] text-[var(--brand-primary-fg)] flex items-center justify-center mx-auto mb-3">
            <Building2 className="w-6 h-6" />
          </div>
          <h1 className="text-2xl font-bold tracking-tight">
            Create Workspace
          </h1>
          <p className="text-sm text-[var(--brand-muted)] mt-1">
            Register your independent tenant workspace with custom branding & subdomain.
          </p>
        </div>

        <Card>
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
            <div className="grid sm:grid-cols-2 gap-4">
              <Input
                id="gymName"
                label="Gym Business Name"
                placeholder="FitZone Gym"
                error={errors.gymName?.message}
                {...register("gymName", {
                  onChange: (e) => {
                    const auto = e.target.value
                      .toLowerCase()
                      .replace(/[^a-z0-9]+/g, "-")
                      .replace(/^-|-$/g, "");
                    setValue("slug", auto, { shouldValidate: true });
                  },
                })}
              />
              <Input
                id="slug"
                label="Subdomain Slug"
                placeholder="fitzone"
                error={errors.slug?.message}
                {...register("slug")}
              />
            </div>

            <div className="text-xs px-3.5 py-2 rounded-xl bg-[var(--brand-bg)] border border-[var(--brand-border)] text-[var(--brand-muted)]">
              Workspace URL preview:{" "}
              <span className="font-mono text-[var(--brand-text)]">
                https://{slugValue}.gymflex.com
              </span>
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              <Input
                id="ownerName"
                label="Owner Full Name"
                placeholder="Alex Mercer"
                error={errors.ownerName?.message}
                {...register("ownerName")}
              />
              <Input
                id="phone"
                label="Contact Phone"
                placeholder="+1 (555) 123-4567"
                error={errors.phone?.message}
                {...register("phone")}
              />
            </div>

            <Input
              id="email"
              type="email"
              label="Owner Email"
              placeholder="owner@fitzone.com"
              error={errors.email?.message}
              {...register("email")}
            />

            <div className="grid sm:grid-cols-2 gap-4">
              <Input
                id="password"
                type="password"
                label="Password (min 8 chars)"
                placeholder="••••••••"
                error={errors.password?.message}
                {...register("password")}
              />
              <div className="flex flex-col gap-1.5">
                <label className="text-sm font-medium">Primary Brand Color</label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={colorValue}
                    onChange={(e) => setValue("primaryColor", e.target.value)}
                    className="w-11 h-10 rounded-lg border border-[var(--brand-border)] bg-transparent cursor-pointer"
                  />
                  <Input
                    aria-label="Primary color hex"
                    error={errors.primaryColor?.message}
                    {...register("primaryColor")}
                  />
                </div>
              </div>
            </div>

            <Button type="submit" size="lg" className="w-full" disabled={isSubmitting}>
              {isSubmitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" /> Creating workspace...
                </>
              ) : (
                <>
                  Create Workspace <ArrowRight className="w-4 h-4" />
                </>
              )}
            </Button>
          </form>

          <p className="text-center text-sm text-[var(--brand-muted)] mt-5">
            Already have an account?{" "}
            <Link to="/login" className="text-[var(--brand-primary)] hover:underline">
              Sign in
            </Link>
          </p>
        </Card>
      </div>
    </div>
  );
}
