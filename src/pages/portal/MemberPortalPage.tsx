import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import { Activity, CreditCard, Dumbbell, IdCard } from "lucide-react";
import { toast } from "sonner";
import { apiClient } from "../../services/api";
import { useTenantTheme } from "../../context/TenantThemeContext";
import { Card } from "../../components/ui/Card";
import { Button } from "../../components/ui/Button";
import { Input } from "../../components/ui/Input";
import { Badge, DashboardCard, LoadingSpinner, statusTone } from "../../components/common/UI";
import type { ApiEnvelope, MemberRecord } from "../../types/saas";

export default function MemberPortalPage() {
  const qc = useQueryClient();
  const { branding } = useTenantTheme();
  const [bodyWeight, setBodyWeight] = useState("");
  const [duration, setDuration] = useState("45");
  const [notes, setNotes] = useState("");

  const { data: member, isLoading } = useQuery({
    queryKey: ["portal-me"],
    queryFn: async () => {
      const res = await apiClient.get<ApiEnvelope<MemberRecord>>("/portal/me");
      return res.data.data;
    },
  });

  const logMutation = useMutation({
    mutationFn: () =>
      apiClient.post("/workouts/progress", {
        body_weight_kg: bodyWeight ? Number(bodyWeight) : undefined,
        duration_min: duration ? Number(duration) : undefined,
        notes: notes || "Completed training session",
      }),
    onSuccess: () => {
      toast.success("Progress logged!");
      setNotes("");
      qc.invalidateQueries({ queryKey: ["portal-me"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  if (isLoading || !member) return <LoadingSpinner label="Loading your portal..." />;

  const activeMembership = member.memberships?.find((m) => m.status === "ACTIVE");

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">
          Welcome, {member.full_name}
        </h1>
        <p className="text-sm text-[var(--brand-muted)]">
          Your personal {branding.gym_name} membership, workouts, and progress hub.
        </p>
      </div>

      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <DashboardCard
          title="Current Plan"
          value={activeMembership?.plan.name || "None"}
          subtitle={
            activeMembership
              ? `Valid till ${format(new Date(activeMembership.end_date), "MMM d, yyyy")}`
              : undefined
          }
          icon={<IdCard className="w-5 h-5" />}
        />
        <DashboardCard
          title="Workouts Assigned"
          value={member.workout_assignments?.length || 0}
          icon={<Dumbbell className="w-5 h-5" />}
        />
        <DashboardCard
          title="Sessions Logged"
          value={member.workout_progress?.length || 0}
          icon={<Activity className="w-5 h-5" />}
        />
        <DashboardCard
          title="Payments"
          value={member.payments?.length || 0}
          icon={<CreditCard className="w-5 h-5" />}
        />
      </div>

      <div className="grid lg:grid-cols-2 gap-6">
        <Card className="space-y-4">
          <h2 className="text-base font-semibold">Log Workout Progress</h2>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              logMutation.mutate();
            }}
            className="space-y-3"
          >
            <div className="grid grid-cols-2 gap-3">
              <Input
                label="Body Weight (kg)"
                type="number"
                step="0.1"
                value={bodyWeight}
                onChange={(e) => setBodyWeight(e.target.value)}
              />
              <Input
                label="Duration (min)"
                type="number"
                value={duration}
                onChange={(e) => setDuration(e.target.value)}
              />
            </div>
            <Input
              label="Notes"
              placeholder="Great pump, hit a PR!"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
            <Button type="submit" disabled={logMutation.isPending}>
              Log Session
            </Button>
          </form>
        </Card>

        <Card>
          <h2 className="text-base font-semibold mb-4">My Payment History</h2>
          <div className="space-y-2.5">
            {!member.payments?.length ? (
              <p className="text-sm text-[var(--brand-muted)]">No payments yet.</p>
            ) : (
              member.payments.map((p) => (
                <div
                  key={p.id}
                  className="flex items-center justify-between text-sm p-3 rounded-xl bg-[var(--brand-bg)]"
                >
                  <div>
                    <p className="font-medium">{p.description || "Payment"}</p>
                    <p className="text-xs text-[var(--brand-muted)]">
                      {format(new Date(p.created_at), "MMM d, yyyy")}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="font-semibold">${Number(p.amount)}</p>
                    <Badge tone={statusTone(p.status)}>{p.status}</Badge>
                  </div>
                </div>
              ))
            )}
          </div>
        </Card>
      </div>
    </div>
  );
}
