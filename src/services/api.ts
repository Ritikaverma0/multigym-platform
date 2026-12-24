import axios from "axios";

export const API_ORIGIN =
  (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, "") ||
  "http://localhost:5000";

const TOKEN_STORAGE_KEY = "gymflex_token";
const DEV_TENANT_KEY = "gymflex_dev_tenant_slug";

export const tokenStorage = {
  get: () => localStorage.getItem(TOKEN_STORAGE_KEY),
  set: (token: string) => localStorage.setItem(TOKEN_STORAGE_KEY, token),
  clear: () => localStorage.removeItem(TOKEN_STORAGE_KEY),
};

export const devTenantStorage = {
  get: () => localStorage.getItem(DEV_TENANT_KEY) || "",
  set: (slug: string) => {
    if (slug) localStorage.setItem(DEV_TENANT_KEY, slug);
    else localStorage.removeItem(DEV_TENANT_KEY);
  },
};

export const apiClient = axios.create({
  baseURL: `${API_ORIGIN}/api`,
  withCredentials: true,
  headers: {
    "Content-Type": "application/json",
  },
});

apiClient.interceptors.request.use((config) => {
  const token = tokenStorage.get();
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  const devSlug = devTenantStorage.get();
  if (devSlug && import.meta.env.DEV) {
    config.headers["x-tenant-slug"] = devSlug;
  }
  return config;
});

apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    const message =
      error?.response?.data?.error?.message ||
      error?.response?.data?.message ||
      error?.message ||
      "Request failed";
    return Promise.reject(new Error(message));
  }
);

export function resolveAssetUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  if (url.startsWith("http://") || url.startsWith("https://") || url.startsWith("data:")) {
    return url;
  }
  return `${API_ORIGIN}${url.startsWith("/") ? "" : "/"}${url}`;
}
