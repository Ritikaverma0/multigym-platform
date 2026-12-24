import { useQuery } from "@tanstack/react-query";
import { format } from "date-fns";
import {
  Activity,
  Ban,
  Building2,
  CheckCircle2,
  CreditCard,
  DollarSign,
  Users,
} from "lucide-react";
import { Link } from "react-router-dom";
import { apiClient } from "../../services/api";
import { Card } from "../../components/ui/Card";
import { Button } from "../../components/ui/Button";
import {
  Badge,
  DashboardCard,
  LoadingSpinner,
  statusTone,
} from "../../components/common/UI";
import type { ApiEnvelope } from "../../types/saas";

interface PlatformStats {
  totalGyms: number;
  activeGyms: number;
  trialGyms: number;
  suspendedGyms: number;
  totalMembers: number;
  totalSubscriptions: number;
  monthlyRecurringRevenue: number;
  recentRegistrations: Array<{
    id: string;
    name: string;
    slug: string;
    status: string;
    created_at: string;
    branding?: { primary_color: string } | null;
    _count: { members: number; users: number };
    platform_subscriptions: Array<{ plan_name: string; monthly_price: string | number }>;
  }>;
  recentActivity: Array<{
    id: string;
    action: string;
    entity_type: string;
    created_at: string;
    tenant?: { name: string; slug: string } | null;
    user?: { full_name: string; email: string } | null;
  }>;
}

export default function PlatformDashboard() {
  const { data, isLoading } = useQuery({
    queryKey: ["platform-stats"],
    queryFn: async () => {
      const res = await apiClient.get<ApiEnvelope<PlatformStats>>("/platform/stats");
      return res.data.data;
    },
  });

  if (isLoading || !data) {
    return <LoadingSpinner label="Loading platform analytics..." />;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Platform Overview</h1>
          <p className="text-sm text-[var(--brand-muted)]">
            Monitor all registered gym tenants, subscriptions, and recurring revenue.
          </p>
        </div>
        <Link to="/platform/tenants">
          <Button>
            <Building2 className="w-4 h-4" /> Manage Gyms
          </Button>
        </Link>
      </div>

      <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-4">
        <DashboardCard
          title="Total Gyms"
          value={data.totalGyms}
          subtitle={`${data.trialGyms} on trial`}
          icon={<Building2 className="w-5 h-5" />}
        />
        <DashboardCard
          title="Active Gyms"
          value={data.activeGyms}
          icon={<CheckCircle2 className="w-5 h-5" />}
        />
        <DashboardCard
          title="Suspended Gyms"
          value={data.suspendedGyms}
          icon={<Ban className="w-5 h-5" />}
        />
        <DashboardCard
          title="Platform Members"
          value={data.totalMembers}
          icon={<Users className="w-5 h-5" />}
        />
        <DashboardCard
          title="Active Subscriptions"
          value={data.totalSubscriptions}
          icon={<CreditCard className="w-5 h-5" />}
        />
        <DashboardCard
          title="Monthly Recurring Revenue"
          value={`$${data.monthlyRecurringRevenue.toLocaleString()}`}
          icon={<DollarSign className="w-5 h-5" />}
        />
      </div>

      <div className="grid lg:grid-cols-2 gap-6">
        <Card>
          <h2 className="text-base font-semibold mb-4">Recent Gym Registrations</h2>
          <div className="space-y-3">
            {data.recentRegistrations.length === 0 ? (
              <p className="text-sm text-[var(--brand-muted)]">No gyms registered yet.</p>
            ) : (
              data.recentRegistrations.map((tenant) => (
                <div
                  key={tenant.id}
                  className="flex items-center justify-between gap-3 p-3 rounded-xl bg-[var(--brand-bg)] border border-[var(--brand-border)]"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className="w-3 h-3 rounded-full shrink-0"
                      style={{ backgroundColor: tenant.branding?.primary_color || "#2563eb" }}
                    />
                    <div className="min-w-0">
                      <p className="font-medium text-sm truncate">{tenant.name}</p>
                      <p className="text-xs text-[var(--brand-muted)] truncate">
                        {tenant.slug}.gymflex.com · {tenant._count.members} members
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <Badge tone={statusTone(tenant.status)}>{tenant.status}</Badge>
                  </div>
                </div>
              ))
            )}
          </div>
        </Card>

        <Card>
          <div className="flex items-center gap-2 mb-4">
            <Activity className="w-4 h-4 text-[var(--brand-primary)]" />
            <h2 className="text-base font-semibold">Recent Platform Activity</h2>
          </div>
          <div className="space-y-3">
            {data.recentActivity.length === 0 ? (
              <p className="text-sm text-[var(--brand-muted)]">No audit events recorded yet.</p>
            ) : (
              data.recentActivity.map((log) => (
                <div
                  key={log.id}
                  className="flex items-start justify-between gap-3 text-sm pb-3 border-b border-[var(--brand-border)] last:border-0 last:pb-0"
                >
                  <div className="min-w-0">
                    <p className="font-medium truncate">{log.action}</p>
                    <p className="text-xs text-[var(--brand-muted)] truncate">
                      {log.tenant?.name || "Platform"} · {log.user?.full_name || "System"}
                    </p>
                  </div>
                  <span className="text-xs text-[var(--brand-muted)] whitespace-nowrap">
                    {format(new Date(log.created_at), "MMM d, HH:mm")}
                  </span>
                </div>
              ))
            )}
          </div>
        </Card>
      </div>
    </div>
  );
}
