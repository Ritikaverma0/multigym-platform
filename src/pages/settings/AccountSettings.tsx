import { useEffect, useRef, useState } from "react";
import { Accessibility, ImagePlus, LockKeyhole, Moon, Sun, Trash2, UserRound } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "../../context/AuthContext";
import { useTenantTheme } from "../../context/TenantThemeContext";
import { apiClient, resolveAssetUrl } from "../../services/api";
import type { ApiEnvelope, AuthUser } from "../../types/saas";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { Input } from "../../components/ui/Input";

export default function AccountSettings() {
  const { user, refreshUser } = useAuth();
  const { colorMode, setColorMode, reduceMotion, setReduceMotion } = useTenantTheme();
  const fileInput = useRef<HTMLInputElement>(null);
  const [profile, setProfile] = useState({ fullName: "", email: "", phone: "" });
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [savingProfile, setSavingProfile] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);

  useEffect(() => {
    if (!user) return;
    setProfile({
      fullName: user.fullName,
      email: user.email,
      phone: user.phone || "",
    });
  }, [user]);

  const saveProfile = async (event: React.FormEvent) => {
    event.preventDefault();
    setSavingProfile(true);
    try {
      await apiClient.put<ApiEnvelope<AuthUser>>("/auth/account", {
        ...profile,
        phone: profile.phone || null,
      });
      await refreshUser();
      toast.success("Account details updated.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not update account.");
    } finally {
      setSavingProfile(false);
    }
  };

  const changePassword = async (event: React.FormEvent) => {
    event.preventDefault();
    setSavingPassword(true);
    try {
      await apiClient.post("/auth/change-password", {
        currentPassword,
        newPassword,
      });
      setCurrentPassword("");
      setNewPassword("");
      toast.success("Password changed.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not change password.");
    } finally {
      setSavingPassword(false);
    }
  };

  const uploadPhoto = async (file?: File) => {
    if (!file) return;
    if (!new Set(["image/png", "image/jpeg", "image/webp"]).has(file.type)) {
      toast.error("Choose a PNG, JPEG, or WebP image.");
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      toast.error("Profile photos must be 2 MB or smaller.");
      return;
    }
    setUploadingPhoto(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      await apiClient.post("/auth/avatar", formData, {
        headers: { "Content-Type": "multipart/form-data" },
      });
      await refreshUser();
      toast.success("Profile photo updated.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not upload photo.");
    } finally {
      setUploadingPhoto(false);
      if (fileInput.current) fileInput.current.value = "";
    }
  };

  const removePhoto = async () => {
    try {
      await apiClient.delete("/auth/avatar");
      await refreshUser();
      toast.success("Profile photo removed.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not remove photo.");
    }
  };

  const avatarUrl = resolveAssetUrl(user?.avatarUrl);
  const initials = user?.fullName
    .split(" ")
    .map((part) => part[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">My Account</h1>
        <p className="text-sm text-[var(--brand-muted)] mt-1">
          Update your profile, sign-in details, and how the app feels to use.
        </p>
      </div>

      <Card className="space-y-5">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[var(--brand-primary)]/15 text-[var(--brand-primary)] flex items-center justify-center">
            <UserRound className="w-5 h-5" />
          </div>
          <div>
            <h2 className="font-semibold">Profile</h2>
            <p className="text-xs text-[var(--brand-muted)]">Your details and profile photo</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-4">
          {avatarUrl ? (
            <img src={avatarUrl} alt="Your profile" className="w-20 h-20 rounded-full object-cover border border-[var(--brand-border)]" />
          ) : (
            <div className="w-20 h-20 rounded-full bg-[var(--brand-primary)]/20 text-[var(--brand-primary)] flex items-center justify-center text-xl font-semibold">
              {initials || "?"}
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            <input
              ref={fileInput}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="hidden"
              onChange={(event) => uploadPhoto(event.target.files?.[0])}
            />
            <Button type="button" variant="secondary" disabled={uploadingPhoto} onClick={() => fileInput.current?.click()}>
              <ImagePlus className="w-4 h-4" /> {uploadingPhoto ? "Uploading..." : "Upload photo"}
            </Button>
            {user?.avatarUrl && (
              <Button type="button" variant="ghost" onClick={removePhoto}>
                <Trash2 className="w-4 h-4" /> Remove photo
              </Button>
            )}
            <span className="self-center text-xs text-[var(--brand-muted)]">PNG, JPEG, or WebP · up to 2 MB</span>
          </div>
        </div>

        <form onSubmit={saveProfile} className="space-y-4">
          <div className="grid sm:grid-cols-2 gap-4">
            <Input label="Full name" required minLength={2} value={profile.fullName} onChange={(e) => setProfile({ ...profile, fullName: e.target.value })} />
            <Input label="Email" type="email" required value={profile.email} onChange={(e) => setProfile({ ...profile, email: e.target.value })} />
            <Input label="Phone" type="tel" value={profile.phone} onChange={(e) => setProfile({ ...profile, phone: e.target.value })} />
          </div>
          <Button type="submit" disabled={savingProfile}>
            {savingProfile ? "Saving..." : "Save profile"}
          </Button>
        </form>
      </Card>

      <Card className="space-y-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[var(--brand-primary)]/15 text-[var(--brand-primary)] flex items-center justify-center">
            <LockKeyhole className="w-5 h-5" />
          </div>
          <div>
            <h2 className="font-semibold">Password</h2>
            <p className="text-xs text-[var(--brand-muted)]">Choose a new password for your account</p>
          </div>
        </div>
        <form onSubmit={changePassword} className="grid sm:grid-cols-2 gap-4 items-end">
          <Input label="Current password" type="password" required value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} />
          <Input label="New password (min 8 characters)" type="password" minLength={8} required value={newPassword} onChange={(e) => setNewPassword(e.target.value)} />
          <Button type="submit" disabled={savingPassword}>
            {savingPassword ? "Updating..." : "Change password"}
          </Button>
        </form>
      </Card>

      <Card className="space-y-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[var(--brand-primary)]/15 text-[var(--brand-primary)] flex items-center justify-center">
            <Accessibility className="w-5 h-5" />
          </div>
          <div>
            <h2 className="font-semibold">Appearance & comfort</h2>
            <p className="text-xs text-[var(--brand-muted)]">Your choices are saved on this device.</p>
          </div>
        </div>
        <div className="grid sm:grid-cols-2 gap-4">
          <label className="flex items-center justify-between gap-3 rounded-xl border border-[var(--brand-border)] p-4">
            <span className="flex items-center gap-2 text-sm font-medium">
              {colorMode === "dark" ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
              Color theme
            </span>
            <select
              value={colorMode}
              onChange={(event) => setColorMode(event.target.value as "dark" | "light")}
              className="rounded-lg border border-[var(--brand-border)] bg-[var(--brand-bg)] px-3 py-2 text-sm"
            >
              <option value="dark">Dark</option>
              <option value="light">Light</option>
            </select>
          </label>
          <label className="flex items-center justify-between gap-3 rounded-xl border border-[var(--brand-border)] p-4 cursor-pointer">
            <span>
              <span className="block text-sm font-medium">Reduce animation</span>
              <span className="block text-xs text-[var(--brand-muted)] mt-1">Use less movement while browsing.</span>
            </span>
            <input
              type="checkbox"
              checked={reduceMotion}
              onChange={(event) => setReduceMotion(event.target.checked)}
              className="h-4 w-4 accent-[var(--brand-primary)]"
            />
          </label>
        </div>
      </Card>
    </div>
  );
}
