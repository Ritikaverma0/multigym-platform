import { useEffect, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Dumbbell, Eye, RotateCcw, Save, Upload } from "lucide-react";
import { toast } from "sonner";
import { apiClient, resolveAssetUrl } from "../../services/api";
import { useTenantTheme } from "../../context/TenantThemeContext";
import { Card } from "../../components/ui/Card";
import { Button } from "../../components/ui/Button";
import { Input } from "../../components/ui/Input";
import { Textarea } from "../../components/ui/Textarea";
import { LoadingSpinner } from "../../components/common/UI";
import type { ApiEnvelope, TenantBranding } from "../../types/saas";

const PRESET_THEMES = [
  {
    label: "FitZone Blue",
    primary_color: "#2563eb",
    secondary_color: "#0f172a",
    accent_color: "#38bdf8",
    background_color: "#0b1120",
    surface_color: "#111827",
    text_color: "#f8fafc",
  },
  {
    label: "PowerHouse Red",
    primary_color: "#dc2626",
    secondary_color: "#18181b",
    accent_color: "#f97316",
    background_color: "#09090b",
    surface_color: "#18181b",
    text_color: "#fafafa",
  },
  {
    label: "Elite Emerald",
    primary_color: "#10b981",
    secondary_color: "#064e3b",
    accent_color: "#34d399",
    background_color: "#071411",
    surface_color: "#0f241f",
    text_color: "#f0fdf4",
  },
  {
    label: "Light Minimal",
    primary_color: "#4f46e5",
    secondary_color: "#e2e8f0",
    accent_color: "#6366f1",
    background_color: "#f8fafc",
    surface_color: "#ffffff",
    text_color: "#0f172a",
  },
];

export default function BrandingSettings() {
  const { setPreviewBranding, setBranding } = useTenantTheme();
  const [draft, setDraft] = useState<TenantBranding | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ["tenant-branding"],
    queryFn: async () => {
      const res = await apiClient.get<ApiEnvelope<{ branding: TenantBranding }>>(
        "/tenant/branding"
      );
      return res.data.data.branding;
    },
  });

  const form = draft ?? data ?? null;

  // Apply live preview to the entire app as the user edits!
  useEffect(() => {
    if (draft) {
      setPreviewBranding(draft);
    }
    return () => setPreviewBranding(null);
  }, [draft, setPreviewBranding]);

  const updateForm = (patch: Partial<TenantBranding>) => {
    setDraft((prev) => {
      const base = prev ?? data;
      return base ? { ...base, ...patch } : null;
    });
  };

  const saveMutation = useMutation({
    mutationFn: async (payload: TenantBranding) => {
      const res = await apiClient.put<ApiEnvelope<TenantBranding>>(
        "/tenant/branding",
        payload
      );
      return res.data.data;
    },
    onSuccess: (updated) => {
      setBranding(updated);
      setDraft(updated);
      toast.success("White-label branding saved and applied!");
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const handleUpload = async (
    field: "logo_url" | "favicon_url" | "login_background_url",
    file?: File
  ) => {
    if (!file) return;
    const fd = new FormData();
    fd.append("file", file);
    try {
      const res = await apiClient.post<ApiEnvelope<{ url: string }>>(
        "/tenant/branding/upload",
        fd,
        { headers: { "Content-Type": "multipart/form-data" } }
      );
      updateForm({ [field]: res.data.data.url });
      toast.success("Image uploaded — click Save to persist");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Upload failed");
    }
  };

  if (isLoading || !form) return <LoadingSpinner label="Loading branding settings..." />;

  const logoPreview = resolveAssetUrl(form.logo_url);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">White-Label Branding</h1>
          <p className="text-sm text-[var(--brand-muted)]">
            Changes preview live across your sidebar, buttons, forms, and dashboards before saving.
          </p>
        </div>
        <div className="flex gap-2">
          <Button
            variant="secondary"
            onClick={() => setDraft(null)}
            disabled={saveMutation.isPending}
          >
            <RotateCcw className="w-4 h-4" /> Reset
          </Button>
          <Button onClick={() => saveMutation.mutate(form)} disabled={saveMutation.isPending}>
            <Save className="w-4 h-4" /> {saveMutation.isPending ? "Saving..." : "Save Branding"}
          </Button>
        </div>
      </div>

      {/* Theme Presets */}
      <Card>
        <p className="text-xs font-semibold uppercase tracking-wider text-[var(--brand-muted)] mb-3">
          Quick Theme Presets
        </p>
        <div className="flex flex-wrap gap-2.5">
          {PRESET_THEMES.map((preset) => (
            <button
              key={preset.label}
              type="button"
              onClick={() =>
                updateForm({
                  primary_color: preset.primary_color,
                  secondary_color: preset.secondary_color,
                  accent_color: preset.accent_color,
                  background_color: preset.background_color,
                  surface_color: preset.surface_color,
                  text_color: preset.text_color,
                })
              }
              className="flex items-center gap-2 px-3 py-2 rounded-xl border border-[var(--brand-border)] bg-[var(--brand-bg)] text-xs font-medium hover:border-[var(--brand-primary)] transition-colors cursor-pointer"
            >
              <span
                className="w-3.5 h-3.5 rounded-full border border-white/20"
                style={{ backgroundColor: preset.primary_color }}
              />
              {preset.label}
            </button>
          ))}
        </div>
      </Card>

      <div className="grid xl:grid-cols-3 gap-6">
        {/* Form controls */}
        <div className="xl:col-span-2 space-y-6">
          <Card className="space-y-4">
            <h2 className="text-base font-semibold">Identity & Assets</h2>
            <Input
              label="Gym Display Name"
              value={form.gym_name}
              onChange={(e) => updateForm({ gym_name: e.target.value })}
            />

            <div className="grid sm:grid-cols-3 gap-4">
              {(
                [
                  { key: "logo_url", label: "Logo URL" },
                  { key: "favicon_url", label: "Favicon URL" },
                  { key: "login_background_url", label: "Login BG URL" },
                ] as const
              ).map(({ key, label }) => (
                <div key={key} className="space-y-2">
                  <Input
                    label={label}
                    value={form[key] || ""}
                    placeholder="/uploads/..."
                    onChange={(e) => updateForm({ [key]: e.target.value })}
                  />
                  <label className="inline-flex items-center gap-1.5 text-xs text-[var(--brand-primary)] hover:underline cursor-pointer">
                    <Upload className="w-3.5 h-3.5" /> Upload file
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => handleUpload(key, e.target.files?.[0])}
                    />
                  </label>
                </div>
              ))}
            </div>

            <Textarea
              label="Login Page Welcome Message"
              rows={2}
              value={form.login_welcome_message}
              onChange={(e) =>
                updateForm({ login_welcome_message: e.target.value })
              }
            />
          </Card>

          <Card className="space-y-4">
            <h2 className="text-base font-semibold">Color Palette</h2>
            <div className="grid sm:grid-cols-2 md:grid-cols-3 gap-4">
              {(
                [
                  { key: "primary_color", label: "Primary" },
                  { key: "secondary_color", label: "Secondary" },
                  { key: "accent_color", label: "Accent" },
                  { key: "background_color", label: "Background" },
                  { key: "surface_color", label: "Card Surface" },
                  { key: "text_color", label: "Text Color" },
                ] as const
              ).map(({ key, label }) => (
                <div key={key} className="space-y-1.5">
                  <label className="text-sm font-medium">{label}</label>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={form[key]}
                      onChange={(e) => updateForm({ [key]: e.target.value })}
                      className="w-10 h-10 rounded-lg border border-[var(--brand-border)] bg-transparent cursor-pointer shrink-0"
                    />
                    <Input
                      value={form[key]}
                      onChange={(e) => updateForm({ [key]: e.target.value })}
                    />
                  </div>
                </div>
              ))}
            </div>
          </Card>

          <Card className="space-y-4">
            <h2 className="text-base font-semibold">Contact Details</h2>
            <div className="grid sm:grid-cols-2 gap-4">
              <Input
                label="Contact Email"
                value={form.contact_email || ""}
                onChange={(e) => updateForm({ contact_email: e.target.value })}
              />
              <Input
                label="Phone Number"
                value={form.phone_number || ""}
                onChange={(e) => updateForm({ phone_number: e.target.value })}
              />
              <Input
                label="Address"
                value={form.address || ""}
                onChange={(e) => updateForm({ address: e.target.value })}
              />
              <Input
                label="Website URL"
                value={form.website_url || ""}
                onChange={(e) => updateForm({ website_url: e.target.value })}
              />
            </div>
          </Card>
        </div>

        {/* Live Preview Card */}
        <div className="space-y-4">
          <Card className="sticky top-24">
            <div className="flex items-center gap-2 mb-4">
              <Eye className="w-4 h-4 text-[var(--brand-primary)]" />
              <h2 className="text-sm font-semibold">Live Brand Preview</h2>
            </div>

            <div
              className="rounded-2xl p-5 border border-[var(--brand-border)] space-y-4"
              style={{
                backgroundColor: form.background_color,
                color: form.text_color,
              }}
            >
              <div className="flex items-center gap-3">
                {logoPreview ? (
                  <img
                    src={logoPreview}
                    alt="Logo preview"
                    className="w-10 h-10 rounded-xl object-cover"
                  />
                ) : (
                  <div
                    className="w-10 h-10 rounded-xl flex items-center justify-center text-white"
                    style={{ backgroundColor: form.primary_color }}
                  >
                    <Dumbbell className="w-5 h-5" />
                  </div>
                )}
                <div>
                  <p className="font-bold text-sm">{form.gym_name}</p>
                  <p className="text-xs opacity-70">Member Portal Preview</p>
                </div>
              </div>

              <p className="text-xs opacity-80 leading-relaxed">
                {form.login_welcome_message}
              </p>

              <div
                className="rounded-xl p-3"
                style={{ backgroundColor: form.surface_color }}
              >
                <p className="text-[10px] uppercase opacity-60">Active Members</p>
                <p
                  className="text-xl font-bold"
                  style={{ color: form.accent_color }}
                >
                  428
                </p>
              </div>

              <button
                type="button"
                className="w-full py-2 rounded-xl text-xs font-semibold text-white"
                style={{ backgroundColor: form.primary_color }}
              >
                Sample Primary Button
              </button>
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
