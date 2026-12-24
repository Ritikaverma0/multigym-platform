import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Building2, Plus } from "lucide-react";
import { toast } from "sonner";
import { apiClient } from "../../services/api";
import { Card } from "../../components/ui/Card";
import { Button } from "../../components/ui/Button";
import { Input } from "../../components/ui/Input";
import { Select } from "../../components/ui/Select";
import {
  Badge,
  EmptyState,
  FilterDropdown,
  LoadingSpinner,
  Modal,
  Pagination,
  SearchInput,
  statusTone,
} from "../../components/common/UI";
import type { ApiEnvelope, PaginationMeta } from "../../types/saas";

interface TenantRow {
  id: string;
  name: string;
  slug: string;
  status: string;
  contact_email: string | null;
  currency: string;
  branding?: { primary_color: string } | null;
  domains: Array<{ domain: string; is_primary: boolean }>;
  platform_subscriptions: Array<{ plan_name: string; monthly_price: string | number; status: string }>;
  _count: { members: number; trainers: number; users: number };
}

export default function PlatformTenants() {
  const qc = useQueryClient();
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const [modalOpen, setModalOpen] = useState(false);

  const [form, setForm] = useState({
    name: "",
    slug: "",
    contactEmail: "",
    ownerName: "",
    ownerPassword: "",
    primaryColor: "#2563eb",
    planName: "Growth SaaS",
    monthlyPrice: "99",
    customDomain: "",
  });

  const { data, isLoading } = useQuery({
    queryKey: ["platform-tenants", page, search, status],
    queryFn: async () => {
      const res = await apiClient.get<ApiEnvelope<TenantRow[]>>("/platform/tenants", {
        params: { page, limit: 15, search, status },
      });
      return { items: res.data.data, meta: res.data.meta as PaginationMeta };
    },
  });

  const createMutation = useMutation({
    mutationFn: () =>
      apiClient.post("/platform/tenants", {
        ...form,
        monthlyPrice: Number(form.monthlyPrice),
        customDomain: form.customDomain || undefined,
      }),
    onSuccess: () => {
      toast.success("Gym tenant created successfully");
      setModalOpen(false);
      setForm({
        name: "",
        slug: "",
        contactEmail: "",
        ownerName: "",
        ownerPassword: "",
        primaryColor: "#2563eb",
        planName: "Growth SaaS",
        monthlyPrice: "99",
        customDomain: "",
      });
      qc.invalidateQueries({ queryKey: ["platform-tenants"] });
      qc.invalidateQueries({ queryKey: ["platform-stats"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const statusMutation = useMutation({
    mutationFn: ({ id, nextStatus }: { id: string; nextStatus: string }) =>
      apiClient.patch(`/platform/tenants/${id}/status`, { status: nextStatus }),
    onSuccess: () => {
      toast.success("Tenant status updated");
      qc.invalidateQueries({ queryKey: ["platform-tenants"] });
      qc.invalidateQueries({ queryKey: ["platform-stats"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Gyms & Tenants</h1>
          <p className="text-sm text-[var(--brand-muted)]">
            Provision, configure, activate, or suspend gym businesses.
          </p>
        </div>
        <Button onClick={() => setModalOpen(true)}>
          <Plus className="w-4 h-4" /> Register New Gym
        </Button>
      </div>

      <Card>
        <div className="flex flex-col sm:flex-row gap-3 mb-5">
          <SearchInput
            value={search}
            onChange={(v) => {
              setSearch(v);
              setPage(1);
            }}
            placeholder="Search by gym name, slug, or email..."
          />
          <FilterDropdown
            value={status}
            onChange={(v) => {
              setStatus(v);
              setPage(1);
            }}
            options={[
              { value: "", label: "All Statuses" },
              { value: "ACTIVE", label: "Active" },
              { value: "TRIAL", label: "Trial" },
              { value: "SUSPENDED", label: "Suspended" },
              { value: "INACTIVE", label: "Inactive" },
            ]}
          />
        </div>

        {isLoading ? (
          <LoadingSpinner />
        ) : !data?.items.length ? (
          <EmptyState
            icon={<Building2 className="w-6 h-6" />}
            title="No gym tenants found"
            description="Register your first gym business to start onboarding owners and members."
            action={
              <Button onClick={() => setModalOpen(true)}>
                <Plus className="w-4 h-4" /> Register New Gym
              </Button>
            }
          />
        ) : (
          <>
            <div className="overflow-x-auto -mx-5 px-5">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-[var(--brand-border)] text-left text-xs uppercase text-[var(--brand-muted)]">
                    <th className="py-3 pr-4">Gym</th>
                    <th className="py-3 px-4">Domain</th>
                    <th className="py-3 px-4">SaaS Plan</th>
                    <th className="py-3 px-4 text-center">Members</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 pl-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--brand-border)]">
                  {data.items.map((tenant) => {
                    const sub = tenant.platform_subscriptions[0];
                    return (
                      <tr key={tenant.id} className="hover:bg-[var(--brand-surface-hover)]/50">
                        <td className="py-3.5 pr-4">
                          <div className="flex items-center gap-2.5">
                            <span
                              className="w-3 h-3 rounded-full shrink-0"
                              style={{ backgroundColor: tenant.branding?.primary_color || "#2563eb" }}
                            />
                            <div>
                              <p className="font-medium">{tenant.name}</p>
                              <p className="text-xs text-[var(--brand-muted)]">{tenant.contact_email}</p>
                            </div>
                          </div>
                        </td>
                        <td className="py-3.5 px-4 font-mono text-xs text-[var(--brand-muted)]">
                          {tenant.domains[0]?.domain || `${tenant.slug}.gymflex.com`}
                        </td>
                        <td className="py-3.5 px-4">
                          {sub ? (
                            <div>
                              <p className="font-medium text-xs">{sub.plan_name}</p>
                              <p className="text-xs text-[var(--brand-muted)]">
                                ${Number(sub.monthly_price)}/mo
                              </p>
                            </div>
                          ) : (
                            "—"
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-center font-medium">
                          {tenant._count.members}
                        </td>
                        <td className="py-3.5 px-4">
                          <Badge tone={statusTone(tenant.status)}>{tenant.status}</Badge>
                        </td>
                        <td className="py-3.5 pl-4 text-right">
                          <div className="inline-flex gap-2">
                            <Select
                              value={tenant.status}
                              onChange={(e) =>
                                statusMutation.mutate({
                                  id: tenant.id,
                                  nextStatus: e.target.value,
                                })
                              }
                              options={[
                                { value: "ACTIVE", label: "Active" },
                                { value: "TRIAL", label: "Trial" },
                                { value: "SUSPENDED", label: "Suspend" },
                                { value: "INACTIVE", label: "Inactive" },
                              ]}
                              className="py-1 px-2 text-xs min-w-[110px]"
                            />
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <Pagination meta={data.meta} onPageChange={setPage} />
          </>
        )}
      </Card>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Register New Gym Tenant" wide>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createMutation.mutate();
          }}
          className="space-y-4"
        >
          <div className="grid sm:grid-cols-2 gap-4">
            <Input
              label="Gym Name"
              required
              value={form.name}
              onChange={(e) => {
                const name = e.target.value;
                const slug = name
                  .toLowerCase()
                  .replace(/[^a-z0-9]+/g, "-")
                  .replace(/^-|-$/g, "");
                setForm((p) => ({ ...p, name, slug }));
              }}
            />
            <Input
              label="Subdomain Slug"
              required
              value={form.slug}
              onChange={(e) => setForm((p) => ({ ...p, slug: e.target.value }))}
            />
          </div>
          <div className="grid sm:grid-cols-2 gap-4">
            <Input
              label="Owner Name"
              required
              value={form.ownerName}
              onChange={(e) => setForm((p) => ({ ...p, ownerName: e.target.value }))}
            />
            <Input
              label="Owner Email"
              type="email"
              required
              value={form.contactEmail}
              onChange={(e) => setForm((p) => ({ ...p, contactEmail: e.target.value }))}
            />
          </div>
          <div className="grid sm:grid-cols-2 gap-4">
            <Input
              label="Temporary Owner Password"
              type="password"
              required
              minLength={8}
              value={form.ownerPassword}
              onChange={(e) => setForm((p) => ({ ...p, ownerPassword: e.target.value }))}
            />
            <Input
              label="Brand Primary Color"
              value={form.primaryColor}
              onChange={(e) => setForm((p) => ({ ...p, primaryColor: e.target.value }))}
            />
          </div>
          <div className="grid sm:grid-cols-3 gap-4">
            <Input
              label="SaaS Plan"
              value={form.planName}
              onChange={(e) => setForm((p) => ({ ...p, planName: e.target.value }))}
            />
            <Input
              label="Monthly Price ($)"
              type="number"
              value={form.monthlyPrice}
              onChange={(e) => setForm((p) => ({ ...p, monthlyPrice: e.target.value }))}
            />
            <Input
              label="Custom Domain (optional)"
              placeholder="www.examplegym.com"
              value={form.customDomain}
              onChange={(e) => setForm((p) => ({ ...p, customDomain: e.target.value }))}
            />
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={createMutation.isPending}>
              {createMutation.isPending ? "Creating..." : "Create Gym"}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
