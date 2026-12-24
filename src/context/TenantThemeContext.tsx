import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { apiClient, devTenantStorage, resolveAssetUrl } from "../services/api";
import type { ApiEnvelope, TenantBranding } from "../types/saas";

export const DEFAULT_BRANDING: TenantBranding = {
  gym_name: "MultiGym",
  logo_url: null,
  favicon_url: null,
  primary_color: "#2563eb",
  secondary_color: "#0f172a",
  accent_color: "#38bdf8",
  background_color: "#0b1120",
  surface_color: "#111827",
  text_color: "#f8fafc",
  login_background_url: null,
  login_welcome_message:
    "Sign in to your gym workspace or manage the MultiGym platform.",
  contact_email: "support@gymflex.com",
  phone_number: null,
  address: null,
  website_url: null,
};

function getContrastColor(hex: string): string {
  const clean = hex.replace("#", "");
  if (clean.length !== 3 && clean.length !== 6) return "#ffffff";
  const full =
    clean.length === 3
      ? clean
          .split("")
          .map((c) => c + c)
          .join("")
      : clean;
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.62 ? "#0f172a" : "#ffffff";
}

function isLightHex(hex: string): boolean {
  return getContrastColor(hex) === "#0f172a";
}

export function applyThemeToDocument(
  branding: TenantBranding,
  colorMode: "dark" | "light" = "dark"
) {
  const root = document.documentElement;
  const bgIsLight = isLightHex(branding.background_color);
  const lightMode = colorMode === "light";

  root.style.setProperty("--brand-primary", branding.primary_color);
  root.style.setProperty("--brand-secondary", branding.secondary_color);
  root.style.setProperty("--brand-accent", branding.accent_color);
  root.style.setProperty("--brand-bg", lightMode ? "#f8fafc" : branding.background_color);
  root.style.setProperty("--brand-surface", lightMode ? "#ffffff" : branding.surface_color);
  root.style.setProperty("--brand-text", lightMode ? "#172033" : branding.text_color);
  root.style.setProperty(
    "--brand-primary-fg",
    getContrastColor(branding.primary_color)
  );
  root.style.setProperty(
    "--brand-muted",
    lightMode || bgIsLight ? "#475569" : "#94a3b8"
  );
  root.style.setProperty(
    "--brand-border",
    lightMode || bgIsLight ? "rgba(15, 23, 42, 0.14)" : "rgba(148, 163, 184, 0.16)"
  );
  root.style.setProperty(
    "--brand-surface-hover",
    lightMode || bgIsLight ? "rgba(15, 23, 42, 0.04)" : "rgba(255, 255, 255, 0.05)"
  );

  document.title = branding.gym_name || "MultiGym";

  const faviconUrl = resolveAssetUrl(branding.favicon_url);
  if (faviconUrl) {
    let link = document.querySelector<HTMLLinkElement>("link[rel~='icon']");
    if (!link) {
      link = document.createElement("link");
      link.rel = "icon";
      document.head.appendChild(link);
    }
    link.href = faviconUrl;
  }
}

interface TenantThemeContextType {
  branding: TenantBranding;
  activeSlug: string;
  colorMode: "dark" | "light";
  reduceMotion: boolean;
  setColorMode: (mode: "dark" | "light") => void;
  setReduceMotion: (enabled: boolean) => void;
  setPreviewBranding: (preview: TenantBranding | null) => void;
  setBranding: (next: TenantBranding) => void;
  loadPublicBranding: (slug?: string) => Promise<void>;
  selectDevTenant: (slug: string) => Promise<void>;
}

const TenantThemeContext = createContext<TenantThemeContextType | null>(null);

export function TenantThemeProvider({ children }: { children: ReactNode }) {
  const [storedBranding, setStoredBranding] =
    useState<TenantBranding>(DEFAULT_BRANDING);
  const [previewBranding, setPreviewBranding] =
    useState<TenantBranding | null>(null);
  const [activeSlug, setActiveSlug] = useState<string>(devTenantStorage.get());
  const [colorMode, setColorMode] = useState<"dark" | "light">(() =>
    localStorage.getItem("multigym_color_mode") === "light" ? "light" : "dark"
  );
  const [reduceMotion, setReduceMotion] = useState(
    () => localStorage.getItem("multigym_reduce_motion") === "true"
  );

  const effectiveBranding = previewBranding ?? storedBranding;

  useEffect(() => {
    localStorage.setItem("multigym_color_mode", colorMode);
    localStorage.setItem("multigym_reduce_motion", String(reduceMotion));
    document.documentElement.dataset.reduceMotion = String(reduceMotion);
    applyThemeToDocument(effectiveBranding, colorMode);
  }, [effectiveBranding, colorMode, reduceMotion]);

  const loadPublicBranding = useCallback(async (slug?: string) => {
    try {
      const targetSlug = slug ?? devTenantStorage.get();
      const res = await apiClient.get<
        ApiEnvelope<{ slug: string | null; branding: TenantBranding }>
      >("/tenant/public-branding", {
        params: targetSlug ? { slug: targetSlug } : undefined,
      });
      if (res.data?.data?.branding) {
        setStoredBranding(res.data.data.branding);
      }
    } catch {
      // Fallback safely to platform default branding when backend is offline
      setStoredBranding(DEFAULT_BRANDING);
    }
  }, []);

  const selectDevTenant = useCallback(
    async (slug: string) => {
      devTenantStorage.set(slug);
      setActiveSlug(slug);
      await loadPublicBranding(slug);
    },
    [loadPublicBranding]
  );

  const setBranding = useCallback((next: TenantBranding) => {
    setPreviewBranding(null);
    setStoredBranding(next);
  }, []);

  useEffect(() => {
    loadPublicBranding();
  }, [loadPublicBranding]);

  return (
    <TenantThemeContext.Provider
      value={{
        branding: effectiveBranding,
        activeSlug,
        colorMode,
        reduceMotion,
        setColorMode,
        setReduceMotion,
        setPreviewBranding,
        setBranding,
        loadPublicBranding,
        selectDevTenant,
      }}
    >
      {children}
    </TenantThemeContext.Provider>
  );
}

export function useTenantTheme() {
  const ctx = useContext(TenantThemeContext);
  if (!ctx) {
    throw new Error("useTenantTheme must be used inside TenantThemeProvider");
  }
  return ctx;
}
