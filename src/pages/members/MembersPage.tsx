import { useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Edit2, Eye, Plus, Trash2, Users } from "lucide-react";
import { toast } from "sonner";
import { apiClient } from "../../services/api";
import { useAuth } from "../../context/AuthContext";
import { Card } from "../../components/ui/Card";
import { Button } from "../../components/ui/Button";
import { Input } from "../../components/ui/Input";
import { Select } from "../../components/ui/Select";
import {
  Badge,
  ConfirmDialog,
  EmptyState,
  FilterDropdown,
  LoadingSpinner,
  Modal,
  Pagination,
  SearchInput,
  statusTone,
} from "../../components/common/UI";
import type {
  ApiEnvelope,
  MemberRecord,
  MembershipPlanRecord,
  PaginationMeta,
  TrainerRecord,
} from "../../types/saas";

const emptyForm = {
  full_name: "",
  email: "",
  phone: "",
  gender: "",
  address: "",
  emergency_contact: "",
  status: "ACTIVE",
  assigned_trainer_id: "",
  plan_id: "",
  portal_access: false,
  portal_password: "",
};

export default function MembersPage() {
  const qc = useQueryClient();
  const { hasPermission } = useAuth();
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<MemberRecord | null>(null);
  const [confirmTarget, setConfirmTarget] = useState<MemberRecord | null>(null);
  const [form, setForm] = useState(emptyForm);

  const { data, isLoading } = useQuery({
    queryKey: ["members", page, search, status],
    queryFn: async () => {
      const res = await apiClient.get<ApiEnvelope<MemberRecord[]>>("/members", {
        params: { page, limit: 12, search, status },
      });
      return { items: res.data.data, meta: res.data.meta as PaginationMeta };
    },
  });

  const { data: trainers = [] } = useQuery({
    queryKey: ["trainers"],
    enabled: hasPermission("trainers:read"),
    queryFn: async () => {
      const res = await apiClient.get<ApiEnvelope<TrainerRecord[]>>("/trainers");
      return res.data.data;
    },
  });

  const { data: plans = [] } = useQuery({
    queryKey: ["membership-plans"],
    enabled: hasPermission("memberships:read"),
    queryFn: async () => {
      const res = await apiClient.get<ApiEnvelope<MembershipPlanRecord[]>>("/membership-plans");
      return res.data.data;
    },
  });

  const saveMutation = useMutation({
    mutationFn: async () => {
      const payload = {
        full_name: form.full_name,
        email: form.email,
        phone: form.phone || null,
        gender: form.gender || null,
        address: form.address || null,
        emergency_contact: form.emergency_contact || null,
        status: form.status,
        assigned_trainer_id: form.assigned_trainer_id || null,
        ...(editing ? {} : { plan_id: form.plan_id || null }),
        ...(editing || !form.portal_access
          ? {}
          : { portal_password: form.portal_password }),
      };
      if (!editing) return apiClient.post("/members", payload);
      await apiClient.put(`/members/${editing.id}`, payload);
      if (form.portal_access && !editing.user_id) {
        await apiClient.post(`/members/${editing.id}/portal-access`, {
          password: form.portal_password,
        });
      }
    },
    onSuccess: () => {
      toast.success(
        editing
          ? form.portal_access && !editing.user_id
            ? "Member updated and portal login created"
            : "Member updated"
          : form.portal_access
            ? "Member added and portal login created"
            : "Member added successfully"
      );
      setModalOpen(false);
      setEditing(null);
      setForm(emptyForm);
      qc.invalidateQueries({ queryKey: ["members"] });
      qc.invalidateQueries({ queryKey: ["dashboard-stats"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => apiClient.delete(`/members/${id}`),
    onSuccess: () => {
      toast.success("Member deactivated");
      setConfirmTarget(null);
      qc.invalidateQueries({ queryKey: ["members"] });
      qc.invalidateQueries({ queryKey: ["dashboard-stats"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const openCreate = () => {
    setEditing(null);
    setForm(emptyForm);
    setModalOpen(true);
  };

  const openEdit = (m: MemberRecord) => {
    setEditing(m);
    setForm({
      full_name: m.full_name,
      email: m.email,
      phone: m.phone || "",
      gender: m.gender || "",
      address: m.address || "",
      emergency_contact: m.emergency_contact || "",
      status: m.status,
      assigned_trainer_id: m.assigned_trainer_id || "",
      plan_id: "",
      portal_access: false,
      portal_password: "",
    });
    setModalOpen(true);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Members</h1>
          <p className="text-sm text-[var(--brand-muted)]">
            Manage member profiles, assigned trainers, and membership status.
          </p>
        </div>
        {hasPermission("members:write") && (
          <Button onClick={openCreate}>
            <Plus className="w-4 h-4" /> Add Member
          </Button>
        )}
      </div>

      <Card>
        <div className="flex flex-col sm:flex-row gap-3 mb-5">
          <SearchInput
            value={search}
            onChange={(v) => {
              setSearch(v);
              setPage(1);
            }}
            placeholder="Search by name, email, phone, or member code..."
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
              { value: "INACTIVE", label: "Inactive" },
              { value: "SUSPENDED", label: "Suspended" },
            ]}
          />
        </div>

        {isLoading ? (
          <LoadingSpinner />
        ) : !data?.items.length ? (
          <EmptyState
            icon={<Users className="w-6 h-6" />}
            title="No members yet"
            description="Add your first gym member to track memberships, attendance, and payments."
            action={
              hasPermission("members:write") ? (
                <Button onClick={openCreate}>
                  <Plus className="w-4 h-4" /> Add Member
                </Button>
              ) : undefined
            }
          />
        ) : (
          <>
            <div className="overflow-x-auto -mx-5 px-5">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-[var(--brand-border)] text-left text-xs uppercase text-[var(--brand-muted)]">
                    <th className="py-3 pr-4">Member</th>
                    <th className="py-3 px-4">Code</th>
                    <th className="py-3 px-4">Current Plan</th>
                    <th className="py-3 px-4">Trainer</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 pl-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--brand-border)]">
                  {data.items.map((m) => (
                    <tr key={m.id} className="hover:bg-[var(--brand-surface-hover)]/50">
                      <td className="py-3.5 pr-4">
                        <p className="font-medium">{m.full_name}</p>
                        <p className="text-xs text-[var(--brand-muted)]">{m.email}</p>
                      </td>
                      <td className="py-3.5 px-4 font-mono text-xs text-[var(--brand-muted)]">
                        {m.member_code || "—"}
                      </td>
                      <td className="py-3.5 px-4">
                        {m.memberships?.[0]?.plan.name || (
                          <span className="text-[var(--brand-muted)]">No plan</span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-[var(--brand-muted)]">
                        {m.assigned_trainer?.full_name || "Unassigned"}
                      </td>
                      <td className="py-3.5 px-4">
                        <Badge tone={statusTone(m.status)}>{m.status}</Badge>
                      </td>
                      <td className="py-3.5 pl-4 text-right">
                        <div className="inline-flex items-center gap-1">
                          <Link
                            to={`/members/${m.id}`}
                            className="p-2 rounded-lg text-[var(--brand-muted)] hover:text-[var(--brand-primary)] hover:bg-[var(--brand-surface-hover)]"
                            title="View profile"
                          >
                            <Eye className="w-4 h-4" />
                          </Link>
                          {hasPermission("members:write") && (
                            <button
                              type="button"
                              onClick={() => openEdit(m)}
                              className="p-2 rounded-lg text-[var(--brand-muted)] hover:text-[var(--brand-text)] hover:bg-[var(--brand-surface-hover)] cursor-pointer"
                              title="Edit"
                            >
                              <Edit2 className="w-4 h-4" />
                            </button>
                          )}
                          {hasPermission("members:delete") && m.status === "ACTIVE" && (
                            <button
                              type="button"
                              onClick={() => setConfirmTarget(m)}
                              className="p-2 rounded-lg text-[var(--brand-muted)] hover:text-red-400 hover:bg-red-500/10 cursor-pointer"
                              title="Deactivate"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination meta={data.meta} onPageChange={setPage} />
          </>
        )}
      </Card>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? "Edit Member" : "Add New Member"}
        wide
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            saveMutation.mutate();
          }}
          className="space-y-4"
        >
          <div className="grid sm:grid-cols-2 gap-4">
            <Input
              label="Full Name"
              required
              value={form.full_name}
              onChange={(e) => setForm({ ...form, full_name: e.target.value })}
            />
            <Input
              label="Email"
              type="email"
              required
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
            />
          </div>
          <div className="grid sm:grid-cols-3 gap-4">
            <Input
              label="Phone"
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
            />
            <Select
              label="Gender"
              value={form.gender}
              onChange={(e) => setForm({ ...form, gender: e.target.value })}
              options={[
                { value: "", label: "Select..." },
                { value: "MALE", label: "Male" },
                { value: "FEMALE", label: "Female" },
                { value: "OTHER", label: "Other" },
                { value: "PREFER_NOT_TO_SAY", label: "Prefer not to say" },
              ]}
            />
            <Select
              label="Status"
              value={form.status}
              onChange={(e) => setForm({ ...form, status: e.target.value })}
              options={[
                { value: "ACTIVE", label: "Active" },
                { value: "INACTIVE", label: "Inactive" },
                { value: "SUSPENDED", label: "Suspended" },
              ]}
            />
          </div>
          <div className="grid sm:grid-cols-2 gap-4">
            <Input
              label="Address"
              value={form.address}
              onChange={(e) => setForm({ ...form, address: e.target.value })}
            />
            <Input
              label="Emergency Contact"
              value={form.emergency_contact}
              onChange={(e) => setForm({ ...form, emergency_contact: e.target.value })}
            />
          </div>
          <div className="grid sm:grid-cols-2 gap-4">
            <Select
              label="Assigned Trainer"
              value={form.assigned_trainer_id}
              onChange={(e) => setForm({ ...form, assigned_trainer_id: e.target.value })}
              options={[
                { value: "", label: "Unassigned" },
                ...trainers.map((t) => ({ value: t.id, label: t.full_name })),
              ]}
            />
            {!editing && (
              <Select
                label="Initial Membership Plan"
                value={form.plan_id}
                onChange={(e) => setForm({ ...form, plan_id: e.target.value })}
                options={[
                  { value: "", label: "Assign later" },
                  ...plans
                    .filter((p) => p.is_active)
                    .map((p) => ({ value: p.id, label: `${p.name} ($${Number(p.price)})` })),
                ]}
              />
            )}
          </div>
          {(!editing || !editing.user_id) && (
            <div className="rounded-xl border border-[var(--brand-border)] p-4 space-y-3">
              <label className="flex items-start gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.portal_access}
                  onChange={(e) =>
                    setForm({ ...form, portal_access: e.target.checked })
                  }
                  className="mt-1 accent-[var(--brand-primary)]"
                />
                <span>
                  <span className="block text-sm font-medium">
                    {editing ? "Enable member portal login" : "Create member portal login"}
                  </span>
                  <span className="block text-xs text-[var(--brand-muted)] mt-1">
                    Share this temporary password securely. The member signs in with this email and can change it under My Account.
                  </span>
                </span>
              </label>
              {form.portal_access && (
                <Input
                  label="Temporary Password"
                  type="password"
                  minLength={8}
                  required
                  value={form.portal_password}
                  onChange={(e) =>
                    setForm({ ...form, portal_password: e.target.value })
                  }
                  placeholder="At least 8 characters"
                />
              )}
            </div>
          )}
          <div className="flex justify-end gap-3 pt-2">
            <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saveMutation.isPending}>
              {saveMutation.isPending ? "Saving..." : editing ? "Save Changes" : "Add Member"}
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(confirmTarget)}
        title="Deactivate Member"
        message={`Deactivate ${confirmTarget?.full_name}? Their history will be preserved.`}
        confirmLabel="Deactivate"
        loading={deleteMutation.isPending}
        onCancel={() => setConfirmTarget(null)}
        onConfirm={() => confirmTarget && deleteMutation.mutate(confirmTarget.id)}
      />
    </div>
  );
}
