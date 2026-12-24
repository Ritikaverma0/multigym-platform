import { useQuery } from "@tanstack/react-query";
import { format } from "date-fns";
import {
  AlertTriangle,
  ClipboardCheck,
  DollarSign,
  UserCheck,
  Users,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Link } from "react-router-dom";
import { apiClient } from "../../services/api";
import { useTenantTheme } from "../../context/TenantThemeContext";
import { Card } from "../../components/ui/Card";
import {
  Badge,
  DashboardCard,
  LoadingSpinner,
  statusTone,
} from "../../components/common/UI";
import type { ApiEnvelope } from "../../types/saas";

interface DashboardStats {
  totalMembers: number;
  activeMembers: number;
  expiredMemberships: number;
  todayAttendance: number;
  monthlyRevenue: number;
  upcomingExpirations: Array<{
    id: string;
    end_date: string;
    member: { id: string; full_name: string; email: string };
    plan: { id: string; name: string };
  }>;
  recentRegistrations: Array<{
    id: string;
    full_name: string;
    email: string;
    status: string;
    created_at: string;
  }>;
  membershipDistribution: Array<{ name: string; count: number }>;
  attendanceTrend: Array<{ date: string; count: number }>;
}

export default function GymDashboard() {
  const { branding } = useTenantTheme();

  const { data, isLoading } = useQuery({
    queryKey: ["dashboard-stats"],
    queryFn: async () => {
      const res = await apiClient.get<ApiEnvelope<DashboardStats>>("/dashboard/stats");
      return res.data.data;
    },
  });

  if (isLoading || !data) {
    return <LoadingSpinner label="Loading gym metrics..." />;
  }

  const pieColors = [
    branding.primary_color,
    branding.accent_color,
    "#10b981",
    "#f59e0b",
    "#8b5cf6",
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">
          {branding.gym_name} Dashboard
        </h1>
        <p className="text-sm text-[var(--brand-muted)]">
          Live snapshot of your gym membership, attendance, and revenue.
        </p>
      </div>

      {/* KPI Row */}
      <div className="grid sm:grid-cols-2 xl:grid-cols-5 gap-4">
        <DashboardCard
          title="Total Members"
          value={data.totalMembers}
          icon={<Users className="w-5 h-5" />}
        />
        <DashboardCard
          title="Active Members"
          value={data.activeMembers}
          icon={<UserCheck className="w-5 h-5" />}
        />
        <DashboardCard
          title="Expired Plans"
          value={data.expiredMemberships}
          icon={<AlertTriangle className="w-5 h-5" />}
        />
        <DashboardCard
          title="Today's Check-Ins"
          value={data.todayAttendance}
          icon={<ClipboardCheck className="w-5 h-5" />}
        />
        <DashboardCard
          title="Monthly Revenue"
          value={`$${data.monthlyRevenue.toLocaleString()}`}
          icon={<DollarSign className="w-5 h-5" />}
        />
      </div>

      {/* Charts */}
      <div className="grid lg:grid-cols-3 gap-6">
        <Card className="lg:col-span-2">
          <h2 className="text-base font-semibold mb-4">7-Day Attendance Trend</h2>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.attendanceTrend}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.15)" />
                <XAxis
                  dataKey="date"
                  tickFormatter={(v) => format(new Date(v), "MMM d")}
                  stroke="#94a3b8"
                  fontSize={12}
                />
                <YAxis allowDecimals={false} stroke="#94a3b8" fontSize={12} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: branding.surface_color,
                    border: "1px solid rgba(148,163,184,0.2)",
                    borderRadius: 12,
                  }}
                />
                <Bar
                  dataKey="count"
                  name="Check-ins"
                  fill={branding.primary_color}
                  radius={[8, 8, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card>
          <h2 className="text-base font-semibold mb-4">Membership Distribution</h2>
          {data.membershipDistribution.length === 0 ? (
            <p className="text-sm text-[var(--brand-muted)] py-16 text-center">
              No active memberships yet.
            </p>
          ) : (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={data.membershipDistribution}
                    dataKey="count"
                    nameKey="name"
                    innerRadius={52}
                    outerRadius={82}
                    paddingAngle={4}
                  >
                    {data.membershipDistribution.map((entry, idx) => (
                      <Cell key={entry.name} fill={pieColors[idx % pieColors.length]} />
                    ))}
                  </Pie>
                  <Tooltip
                    contentStyle={{
                      backgroundColor: branding.surface_color,
                      border: "1px solid rgba(148,163,184,0.2)",
                      borderRadius: 12,
                    }}
                  />
                </PieChart>
              </ResponsiveContainer>
            </div>
          )}
        </Card>
      </div>

      {/* Lists */}
      <div className="grid lg:grid-cols-2 gap-6">
        <Card>
          <h2 className="text-base font-semibold mb-4">Upcoming Expirations (14 Days)</h2>
          <div className="space-y-3">
            {data.upcomingExpirations.length === 0 ? (
              <p className="text-sm text-[var(--brand-muted)]">
                No memberships expiring soon.
              </p>
            ) : (
              data.upcomingExpirations.map((exp) => (
                <div
                  key={exp.id}
                  className="flex items-center justify-between gap-3 p-3 rounded-xl bg-[var(--brand-bg)] border border-[var(--brand-border)]"
                >
                  <div className="min-w-0">
                    <Link
                      to={`/members/${exp.member.id}`}
                      className="font-medium text-sm hover:text-[var(--brand-primary)] truncate block"
                    >
                      {exp.member.full_name}
                    </Link>
                    <p className="text-xs text-[var(--brand-muted)]">{exp.plan.name}</p>
                  </div>
                  <Badge tone="warning">
                    Expires {format(new Date(exp.end_date), "MMM d")}
                  </Badge>
                </div>
              ))
            )}
          </div>
        </Card>

        <Card>
          <h2 className="text-base font-semibold mb-4">Recent Member Registrations</h2>
          <div className="space-y-3">
            {data.recentRegistrations.length === 0 ? (
              <p className="text-sm text-[var(--brand-muted)]">No members registered yet.</p>
            ) : (
              data.recentRegistrations.map((member) => (
                <Link
                  key={member.id}
                  to={`/members/${member.id}`}
                  className="flex items-center justify-between gap-3 p-3 rounded-xl bg-[var(--brand-bg)] border border-[var(--brand-border)] hover:border-[var(--brand-primary)]/50 transition-colors"
                >
                  <div className="min-w-0">
                    <p className="font-medium text-sm truncate">{member.full_name}</p>
                    <p className="text-xs text-[var(--brand-muted)] truncate">{member.email}</p>
                  </div>
                  <Badge tone={statusTone(member.status)}>{member.status}</Badge>
                </Link>
              ))
            )}
          </div>
        </Card>
      </div>
    </div>
  );
}
