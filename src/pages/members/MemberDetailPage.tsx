import { Link, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { format } from "date-fns";
import { ArrowLeft, Mail, Phone, User } from "lucide-react";
import { apiClient } from "../../services/api";
import { Card } from "../../components/ui/Card";
import { Badge, LoadingSpinner, statusTone } from "../../components/common/UI";
import type { ApiEnvelope, MemberRecord } from "../../types/saas";

export default function MemberDetailPage() {
  const { id } = useParams();

  const { data: member, isLoading } = useQuery({
    queryKey: ["member", id],
    enabled: Boolean(id),
    queryFn: async () => {
      const res = await apiClient.get<ApiEnvelope<MemberRecord>>(`/members/${id}`);
      return res.data.data;
    },
  });

  if (isLoading || !member) return <LoadingSpinner label="Loading member profile..." />;

  return (
    <div className="space-y-6">
      <Link
        to="/members"
        className="inline-flex items-center gap-2 text-sm text-[var(--brand-muted)] hover:text-[var(--brand-text)]"
      >
        <ArrowLeft className="w-4 h-4" /> Back to Members
      </Link>

      <Card className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="w-14 h-14 rounded-2xl bg-[var(--brand-primary)]/15 text-[var(--brand-primary)] flex items-center justify-center">
            <User className="w-7 h-7" />
          </div>
          <div>
            <div className="flex items-center gap-2.5 flex-wrap">
              <h1 className="text-xl font-bold">{member.full_name}</h1>
              <Badge tone={statusTone(member.status)}>{member.status}</Badge>
            </div>
            <div className="flex flex-wrap gap-4 text-xs text-[var(--brand-muted)] mt-1">
              <span className="flex items-center gap-1">
                <Mail className="w-3.5 h-3.5" /> {member.email}
              </span>
              {member.phone && (
                <span className="flex items-center gap-1">
                  <Phone className="w-3.5 h-3.5" /> {member.phone}
                </span>
              )}
              <span>Code: {member.member_code || "—"}</span>
            </div>
          </div>
        </div>
        <div className="text-sm text-[var(--brand-muted)]">
          Trainer:{" "}
          <span className="text-[var(--brand-text)] font-medium">
            {member.assigned_trainer?.full_name || "Unassigned"}
          </span>
        </div>
      </Card>

      <div className="grid lg:grid-cols-2 gap-6">
        <Card>
          <h2 className="text-base font-semibold mb-4">Membership History</h2>
          <div className="space-y-3">
            {!member.memberships?.length ? (
              <p className="text-sm text-[var(--brand-muted)]">No memberships assigned.</p>
            ) : (
              member.memberships.map((ms) => (
                <div
                  key={ms.id}
                  className="p-3 rounded-xl bg-[var(--brand-bg)] border border-[var(--brand-border)] flex items-center justify-between"
                >
                  <div>
                    <p className="font-medium text-sm">{ms.plan.name}</p>
                    <p className="text-xs text-[var(--brand-muted)]">
                      {format(new Date(ms.start_date), "MMM d, yyyy")} –{" "}
                      {format(new Date(ms.end_date), "MMM d, yyyy")}
                    </p>
                  </div>
                  <div className="text-right space-y-1">
                    <p className="text-sm font-semibold">${Number(ms.price_paid)}</p>
                    <Badge tone={statusTone(ms.status)}>{ms.status}</Badge>
                  </div>
                </div>
              ))
            )}
          </div>
        </Card>

        <Card>
          <h2 className="text-base font-semibold mb-4">Payment History</h2>
          <div className="space-y-3">
            {!member.payments?.length ? (
              <p className="text-sm text-[var(--brand-muted)]">No payments recorded.</p>
            ) : (
              member.payments.map((p) => (
                <div
                  key={p.id}
                  className="p-3 rounded-xl bg-[var(--brand-bg)] border border-[var(--brand-border)] flex items-center justify-between"
                >
                  <div>
                    <p className="font-medium text-sm">{p.description || "Payment"}</p>
                    <p className="text-xs text-[var(--brand-muted)]">
                      {format(new Date(p.created_at), "MMM d, yyyy")} · {p.method}
                    </p>
                  </div>
                  <div className="text-right space-y-1">
                    <p className="text-sm font-semibold">${Number(p.amount)}</p>
                    <Badge tone={statusTone(p.status)}>{p.status}</Badge>
                  </div>
                </div>
              ))
            )}
          </div>
        </Card>

        <Card>
          <h2 className="text-base font-semibold mb-4">Recent Attendance</h2>
          <div className="space-y-2">
            {!member.attendance?.length ? (
              <p className="text-sm text-[var(--brand-muted)]">No check-ins recorded.</p>
            ) : (
              member.attendance.map((a) => (
                <div
                  key={a.id}
                  className="flex items-center justify-between text-sm py-2 border-b border-[var(--brand-border)] last:border-0"
                >
                  <span>{format(new Date(a.check_in_at), "MMM d, yyyy · HH:mm")}</span>
                  <span className="text-xs text-[var(--brand-muted)]">
                    {a.check_out_at
                      ? `Out ${format(new Date(a.check_out_at), "HH:mm")}`
                      : "Active"}
                  </span>
                </div>
              ))
            )}
          </div>
        </Card>

        <Card>
          <h2 className="text-base font-semibold mb-4">Assigned Workouts</h2>
          <div className="space-y-3">
            {!member.workout_assignments?.length ? (
              <p className="text-sm text-[var(--brand-muted)]">No workouts assigned.</p>
            ) : (
              member.workout_assignments.map((wa) => (
                <div
                  key={wa.id}
                  className="p-3 rounded-xl bg-[var(--brand-bg)] border border-[var(--brand-border)] flex items-center justify-between"
                >
                  <div>
                    <p className="font-medium text-sm">{wa.workout_plan.name}</p>
                    <p className="text-xs text-[var(--brand-muted)] capitalize">
                      {wa.workout_plan.goal} · {wa.workout_plan.difficulty}
                    </p>
                  </div>
                  <Badge tone={statusTone(wa.status)}>{wa.status}</Badge>
                </div>
              ))
            )}
          </div>
        </Card>
      </div>
    </div>
  );
}
