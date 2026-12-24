import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import { IdCard, Plus, RefreshCw, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { apiClient } from "../../services/api";
import { Card } from "../../components/ui/Card";
import { Button } from "../../components/ui/Button";
import { Input } from "../../components/ui/Input";
import { Select } from "../../components/ui/Select";
import { Badge, LoadingSpinner, Modal, statusTone } from "../../components/common/UI";
import type {
  ApiEnvelope,
  MemberMembershipRecord,
  MemberRecord,
  MembershipPlanRecord,
} from "../../types/saas";

export default function MembershipsPage() {
  const qc = useQueryClient();
  const [planModal, setPlanModal] = useState(false);
  const [assignModal, setAssignModal] = useState(false);

  const [planForm, setPlanForm] = useState({
    name: "",
    description: "",
    duration_days: "30",
    price: "49",
    features: "Full Gym Access, Locker Room",
  });

  const [assignForm, setAssignForm] = useState({
    member_id: "",
    plan_id: "",
    payment_method: "CARD",
  });

  const { data: plans = [], isLoading: plansLoading } = useQuery({
    queryKey: ["membership-plans"],
    queryFn: async () => {
      const res = await apiClient.get<ApiEnvelope<MembershipPlanRecord[]>>("/membership-plans");
      return res.data.data;
    },
  });

  const { data: memberships = [] } = useQuery({
    queryKey: ["member-memberships"],
    queryFn: async () => {
      const res = await apiClient.get<ApiEnvelope<MemberMembershipRecord[]>>("/memberships");
      return res.data.data;
    },
  });

  const { data: members = [] } = useQuery({
    queryKey: ["members-all"],
    queryFn: async () => {
      const res = await apiClient.get<ApiEnvelope<MemberRecord[]>>("/members", {
        params: { limit: 100 },
      });
      return res.data.data;
    },
  });

  const createPlanMutation = useMutation({
    mutationFn: () =>
      apiClient.post("/membership-plans", {
        name: planForm.name,
        description: planForm.description || null,
        duration_days: Number(planForm.duration_days),
        price: Number(planForm.price),
        features: planForm.features
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
      }),
    onSuccess: () => {
      toast.success("Membership plan created");
      setPlanModal(false);
      setPlanForm({ name: "", description: "", duration_days: "30", price: "49", features: "" });
      qc.invalidateQueries({ queryKey: ["membership-plans"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const deletePlanMutation = useMutation({
    mutationFn: (id: string) => apiClient.delete(`/membership-plans/${id}`),
    onSuccess: () => {
      toast.success("Plan deleted");
      qc.invalidateQueries({ queryKey: ["membership-plans"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const assignMutation = useMutation({
    mutationFn: () =>
      apiClient.post("/memberships/assign", {
        ...assignForm,
        record_payment: true,
      }),
    onSuccess: () => {
      toast.success("Plan assigned and invoice recorded!");
      setAssignModal(false);
      qc.invalidateQueries({ queryKey: ["member-memberships"] });
      qc.invalidateQueries({ queryKey: ["dashboard-stats"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const renewMutation = useMutation({
    mutationFn: (id: string) =>
      apiClient.post(`/memberships/${id}/renew`, { payment_method: "CARD" }),
    onSuccess: () => {
      toast.success("Membership renewed!");
      qc.invalidateQueries({ queryKey: ["member-memberships"] });
      qc.invalidateQueries({ queryKey: ["dashboard-stats"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  if (plansLoading) return <LoadingSpinner />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Memberships</h1>
          <p className="text-sm text-[var(--brand-muted)]">
            Create plans, assign memberships to members, and handle renewals.
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="secondary" onClick={() => setAssignModal(true)}>
            <IdCard className="w-4 h-4" /> Assign Plan
          </Button>
          <Button onClick={() => setPlanModal(true)}>
            <Plus className="w-4 h-4" /> New Plan
          </Button>
        </div>
      </div>

      {/* Plans Grid */}
      <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-4">
        {plans.map((plan) => (
          <Card key={plan.id} className="flex flex-col justify-between gap-4">
            <div>
              <div className="flex items-start justify-between gap-2 mb-2">
                <h3 className="font-bold text-lg">{plan.name}</h3>
                <button
                  type="button"
                  onClick={() => deletePlanMutation.mutate(plan.id)}
                  className="p-1.5 rounded-lg text-[var(--brand-muted)] hover:text-red-400 hover:bg-red-500/10 cursor-pointer"
                  title="Delete plan"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
              <p className="text-3xl font-bold text-[var(--brand-primary)]">
                ${Number(plan.price)}
                <span className="text-xs font-normal text-[var(--brand-muted)]">
                  {" "}
                  / {plan.duration_days} days
                </span>
              </p>
              {plan.description && (
                <p className="text-sm text-[var(--brand-muted)] mt-2">{plan.description}</p>
              )}
              {Array.isArray(plan.features) && plan.features.length > 0 && (
                <ul className="mt-3 space-y-1 text-xs text-[var(--brand-muted)]">
                  {plan.features.map((f) => (
                    <li key={f}>• {f}</li>
                  ))}
                </ul>
              )}
            </div>
            <div className="flex items-center justify-between pt-3 border-t border-[var(--brand-border)] text-xs">
              <span className="text-[var(--brand-muted)]">
                {plan._count?.member_memberships || 0} active members
              </span>
              <Badge tone={plan.is_active ? "success" : "neutral"}>
                {plan.is_active ? "ACTIVE" : "INACTIVE"}
              </Badge>
            </div>
          </Card>
        ))}
      </div>

      {/* Member Assignments Table */}
      <Card>
        <h2 className="text-base font-semibold mb-4">Active & Historical Assignments</h2>
        <div className="overflow-x-auto -mx-5 px-5">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[var(--brand-border)] text-left text-xs uppercase text-[var(--brand-muted)]">
                <th className="py-3 pr-4">Member</th>
                <th className="py-3 px-4">Plan</th>
                <th className="py-3 px-4">Period</th>
                <th className="py-3 px-4">Paid</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 pl-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--brand-border)]">
              {memberships.map((ms) => (
                <tr key={ms.id}>
                  <td className="py-3 pr-4 font-medium">{ms.member.full_name}</td>
                  <td className="py-3 px-4">{ms.plan.name}</td>
                  <td className="py-3 px-4 text-xs text-[var(--brand-muted)]">
                    {format(new Date(ms.start_date), "MMM d, yyyy")} →{" "}
                    {format(new Date(ms.end_date), "MMM d, yyyy")}
                  </td>
                  <td className="py-3 px-4 font-medium">${Number(ms.price_paid)}</td>
                  <td className="py-3 px-4">
                    <Badge tone={statusTone(ms.status)}>{ms.status}</Badge>
                  </td>
                  <td className="py-3 pl-4 text-right">
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => renewMutation.mutate(ms.id)}
                      disabled={renewMutation.isPending}
                    >
                      <RefreshCw className="w-3.5 h-3.5" /> Renew
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Modal open={planModal} onClose={() => setPlanModal(false)} title="Create Membership Plan">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createPlanMutation.mutate();
          }}
          className="space-y-4"
        >
          <Input
            label="Plan Name"
            required
            value={planForm.name}
            onChange={(e) => setPlanForm({ ...planForm, name: e.target.value })}
          />
          <div className="grid grid-cols-2 gap-4">
            <Input
              label="Price ($)"
              type="number"
              min="0"
              step="0.01"
              required
              value={planForm.price}
              onChange={(e) => setPlanForm({ ...planForm, price: e.target.value })}
            />
            <Input
              label="Duration (days)"
              type="number"
              min="1"
              required
              value={planForm.duration_days}
              onChange={(e) => setPlanForm({ ...planForm, duration_days: e.target.value })}
            />
          </div>
          <Input
            label="Description"
            value={planForm.description}
            onChange={(e) => setPlanForm({ ...planForm, description: e.target.value })}
          />
          <Input
            label="Features (comma-separated)"
            value={planForm.features}
            onChange={(e) => setPlanForm({ ...planForm, features: e.target.value })}
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setPlanModal(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={createPlanMutation.isPending}>
              Create Plan
            </Button>
          </div>
        </form>
      </Modal>

      <Modal open={assignModal} onClose={() => setAssignModal(false)} title="Assign Plan to Member">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            assignMutation.mutate();
          }}
          className="space-y-4"
        >
          <Select
            label="Member"
            required
            value={assignForm.member_id}
            onChange={(e) => setAssignForm({ ...assignForm, member_id: e.target.value })}
            options={[
              { value: "", label: "Select member..." },
              ...members.map((m) => ({ value: m.id, label: `${m.full_name} (${m.email})` })),
            ]}
          />
          <Select
            label="Membership Plan"
            required
            value={assignForm.plan_id}
            onChange={(e) => setAssignForm({ ...assignForm, plan_id: e.target.value })}
            options={[
              { value: "", label: "Select plan..." },
              ...plans.map((p) => ({
                value: p.id,
                label: `${p.name} — $${Number(p.price)} (${p.duration_days}d)`,
              })),
            ]}
          />
          <Select
            label="Payment Method"
            value={assignForm.payment_method}
            onChange={(e) => setAssignForm({ ...assignForm, payment_method: e.target.value })}
            options={[
              { value: "CARD", label: "Card" },
              { value: "CASH", label: "Cash" },
              { value: "UPI", label: "UPI" },
              { value: "BANK_TRANSFER", label: "Bank Transfer" },
            ]}
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setAssignModal(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={assignMutation.isPending}>
              Assign & Record Payment
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
