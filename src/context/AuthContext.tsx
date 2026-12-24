import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { apiClient, tokenStorage } from "../services/api";
import { DEFAULT_BRANDING, useTenantTheme } from "./TenantThemeContext";
import type { ApiEnvelope, AuthUser, RoleCode } from "../types/saas";

interface RegisterGymInput {
  gymName: string;
  slug: string;
  ownerName: string;
  email: string;
  password: string;
  phone?: string;
  primaryColor?: string;
}

interface RegisterMemberInput {
  fullName: string;
  email: string;
  password: string;
  phone?: string;
  tenantSlug?: string;
}

interface AuthContextType {
  user: AuthUser | null;
  isLoading: boolean;
  login: (email: string, password: string) => Promise<AuthUser>;
  registerGym: (data: RegisterGymInput) => Promise<AuthUser>;
  registerMember: (data: RegisterMemberInput) => Promise<AuthUser>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
  hasRole: (...roles: RoleCode[]) => boolean;
  hasPermission: (permission: string) => boolean;
}

const AuthContext = createContext<AuthContextType | null>(null);

export default function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const { setBranding, loadPublicBranding } = useTenantTheme();

  const applyUserBranding = useCallback(
    (u: AuthUser | null) => {
      if (u?.tenant?.branding) {
        setBranding(u.tenant.branding);
      } else if (u?.roles.includes("SUPER_ADMIN")) {
        setBranding(DEFAULT_BRANDING);
      }
    },
    [setBranding]
  );

  const refreshUser = useCallback(async () => {
    const token = tokenStorage.get();
    if (!token) {
      setUser(null);
      setIsLoading(false);
      return;
    }

    try {
      const res = await apiClient.get<ApiEnvelope<AuthUser>>("/auth/me");
      const currentUser = res.data.data;
      setUser(currentUser);
      applyUserBranding(currentUser);
    } catch {
      tokenStorage.clear();
      setUser(null);
    } finally {
      setIsLoading(false);
    }
  }, [applyUserBranding]);

  useEffect(() => {
    refreshUser();
  }, [refreshUser]);

  const login = async (email: string, password: string) => {
    const res = await apiClient.post<
      ApiEnvelope<{ token: string; user: AuthUser }>
    >("/auth/login", { email, password });
    tokenStorage.set(res.data.data.token);
    setUser(res.data.data.user);
    applyUserBranding(res.data.data.user);
    return res.data.data.user;
  };

  const registerGym = async (data: RegisterGymInput) => {
    const res = await apiClient.post<
      ApiEnvelope<{ token: string; user: AuthUser }>
    >("/auth/register-gym", data);
    tokenStorage.set(res.data.data.token);
    setUser(res.data.data.user);
    applyUserBranding(res.data.data.user);
    return res.data.data.user;
  };

  const registerMember = async (data: RegisterMemberInput) => {
    const res = await apiClient.post<
      ApiEnvelope<{ token: string; user: AuthUser }>
    >("/auth/register", data);
    tokenStorage.set(res.data.data.token);
    setUser(res.data.data.user);
    applyUserBranding(res.data.data.user);
    return res.data.data.user;
  };

  const logout = async () => {
    try {
      await apiClient.post("/auth/logout");
    } catch {
      // Ignore logout network error and still clear client session
    }
    tokenStorage.clear();
    setUser(null);
    await loadPublicBranding();
  };

  const hasRole = (...roles: RoleCode[]) => {
    if (!user) return false;
    return user.roles.some((r) => roles.includes(r));
  };

  const hasPermission = (permission: string) => {
    if (!user) return false;
    if (user.roles.includes("SUPER_ADMIN")) return true;
    return user.permissions.includes(permission);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        isLoading,
        login,
        registerGym,
        registerMember,
        logout,
        refreshUser,
        hasRole,
        hasPermission,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
