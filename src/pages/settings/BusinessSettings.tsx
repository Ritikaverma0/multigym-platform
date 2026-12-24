import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Globe, Plus, Trash2, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { apiClient } from "../../services/api";
import { useAuth } from "../../context/AuthContext";
import { Card } from "../../components/ui/Card";
import { Button } from "../../components/ui/Button";
import { Input } from "../../components/ui/Input";
import { Select } from "../../components/ui/Select";
import { Badge, LoadingSpinner, statusTone } from "../../components/common/UI";
import type { ApiEnvelope, TenantDomain } from "../../types/saas";

interface StaffRow {
  id: string;
  full_name: string;
  email: string;
  phone: string | null;
  status: string;
  user_roles: Array<{ role: { code: string; name: string } }>;
}

export default function BusinessSettings() {
  const qc = useQueryClient();
  const { hasPermission } = useAuth();
  const [newDomain, setNewDomain] = useState("");
  const [staffForm, setStaffForm] = useState({
    fullName: "",
    email: "",
    password: "",
    phone: "",
    role: "TRAINER",
  });

  const { data: tenantInfo, isLoading } = useQuery({
    queryKey: ["tenant-branding"],
    queryFn: async () => {
      const res = await apiClient.get<
        ApiEnvelope<{
          tenantName: string;
          slug: string;
          timezone: string;
          currency: string;
          domains: TenantDomain[];
        }>
      >("/tenant/branding");
      return res.data.data;
    },
  });

  const { data: staff = [] } = useQuery({
    queryKey: ["tenant-staff"],
    enabled: hasPermission("staff:read"),
    queryFn: async () => {
      const res = await apiClient.get<ApiEnvelope<StaffRow[]>>("/staff");
      return res.data.data;
    },
  });

  const addDomainMutation = useMutation({
    mutationFn: () => apiClient.post("/tenant/domains", { domain: newDomain }),
    onSuccess: () => {
      toast.success("Custom domain added (pending DNS verification)");
      setNewDomain("");
      qc.invalidateQueries({ queryKey: ["tenant-branding"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const removeDomainMutation = useMutation({
    mutationFn: (id: string) => apiClient.delete(`/tenant/domains/${id}`),
    onSuccess: () => {
      toast.success("Domain removed");
      qc.invalidateQueries({ queryKey: ["tenant-branding"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const createStaffMutation = useMutation({
    mutationFn: () => apiClient.post("/staff", staffForm),
    onSuccess: () => {
      toast.success("Staff account created");
      setStaffForm({ fullName: "", email: "", password: "", phone: "", role: "TRAINER" });
      qc.invalidateQueries({ queryKey: ["tenant-staff"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  if (isLoading || !tenantInfo) return <LoadingSpinner />;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Business, Domains & Staff</h1>
        <p className="text-sm text-[var(--brand-muted)]">
          Manage your custom domains, subdomain routing, and staff role assignments.
        </p>
      </div>

      {/* Domains & DNS Guide */}
      <Card className="space-y-5">
        <div className="flex items-center gap-2">
          <Globe className="w-5 h-5 text-[var(--brand-primary)]" />
          <h2 className="text-base font-semibold">Custom Domains & Subdomains</h2>
        </div>

        <div className="space-y-2.5">
          {tenantInfo.domains.map((dom) => (
            <div
              key={dom.id}
              className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl bg-[var(--brand-bg)] border border-[var(--brand-border)]"
            >
              <div>
                <p className="font-mono text-sm font-medium">{dom.domain}</p>
                {dom.verification_token && !dom.is_verified && (
                  <p className="text-xs text-[var(--brand-muted)] mt-1">
                    TXT Record: <code className="text-[var(--brand-accent)]">{dom.verification_token}</code>
                  </p>
                )}
              </div>
              <div className="flex items-center gap-2">
                {dom.is_primary && <Badge tone="info">Primary</Badge>}
                <Badge tone={dom.is_verified ? "success" : "warning"}>
                  {dom.is_verified ? "Verified" : "Pending DNS"}
                </Badge>
                {!dom.is_primary && hasPermission("settings:write") && (
                  <button
                    type="button"
                    onClick={() => removeDomainMutation.mutate(dom.id)}
                    className="p-1.5 rounded-lg text-red-400 hover:bg-red-500/10 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>

        {hasPermission("settings:write") && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              addDomainMutation.mutate();
            }}
            className="flex flex-col sm:flex-row gap-3"
          >
            <Input
              placeholder="www.yourgym.com"
              value={newDomain}
              onChange={(e) => setNewDomain(e.target.value)}
              required
            />
            <Button type="submit" disabled={addDomainMutation.isPending}>
              <Plus className="w-4 h-4" /> Add Domain
            </Button>
          </form>
        )}

        <div className="text-xs text-[var(--brand-muted)] p-4 rounded-xl bg-[var(--brand-bg)] border border-[var(--brand-border)] space-y-1">
          <p className="font-semibold text-[var(--brand-text)]">DNS Configuration</p>
          <p>• Add a <strong>CNAME</strong> record pointing your custom domain to <code>cname.gymflex.com</code>.</p>
          <p>• Add the <strong>TXT</strong> verification token above at your DNS provider for ownership proof.</p>
          <p>• For subdomains, wildcard DNS (<code>*.gymflex.com</code>) automatically resolves your tenant.</p>
        </div>
      </Card>

      {/* Staff Management */}
      {hasPermission("staff:read") && (
        <Card className="space-y-5">
          <div className="flex items-center gap-2">
            <UserPlus className="w-5 h-5 text-[var(--brand-primary)]" />
            <h2 className="text-base font-semibold">Staff & Role Accounts</h2>
          </div>

          {hasPermission("staff:write") && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                createStaffMutation.mutate();
              }}
              className="grid sm:grid-cols-2 lg:grid-cols-5 gap-3 p-4 rounded-xl bg-[var(--brand-bg)] border border-[var(--brand-border)]"
            >
              <Input
                placeholder="Full Name"
                required
                value={staffForm.fullName}
                onChange={(e) => setStaffForm({ ...staffForm, fullName: e.target.value })}
              />
              <Input
                placeholder="Email"
                type="email"
                required
                value={staffForm.email}
                onChange={(e) => setStaffForm({ ...staffForm, email: e.target.value })}
              />
              <Input
                placeholder="Temp Password"
                type="password"
                minLength={8}
                required
                value={staffForm.password}
                onChange={(e) => setStaffForm({ ...staffForm, password: e.target.value })}
              />
              <Select
                value={staffForm.role}
                onChange={(e) => setStaffForm({ ...staffForm, role: e.target.value })}
                options={[
                  { value: "GYM_ADMIN", label: "Gym Admin" },
                  { value: "TRAINER", label: "Trainer" },
                  { value: "RECEPTIONIST", label: "Receptionist" },
                ]}
              />
              <Button type="submit" disabled={createStaffMutation.isPending}>
                <Plus className="w-4 h-4" /> Add Staff
              </Button>
            </form>
          )}

          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[var(--brand-border)] text-left text-xs uppercase text-[var(--brand-muted)]">
                  <th className="py-2.5 pr-4">Name</th>
                  <th className="py-2.5 px-4">Email</th>
                  <th className="py-2.5 px-4">Role</th>
                  <th className="py-2.5 pl-4">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--brand-border)]">
                {staff.map((s) => (
                  <tr key={s.id}>
                    <td className="py-3 pr-4 font-medium">{s.full_name}</td>
                    <td className="py-3 px-4 text-[var(--brand-muted)]">{s.email}</td>
                    <td className="py-3 px-4">
                      <Badge tone="info">{s.user_roles[0]?.role.name || "Staff"}</Badge>
                    </td>
                    <td className="py-3 pl-4">
                      <Badge tone={statusTone(s.status)}>{s.status}</Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}
