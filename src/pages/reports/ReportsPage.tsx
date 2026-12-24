import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Download } from "lucide-react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { toast } from "sonner";
import { apiClient } from "../../services/api";
import { useTenantTheme } from "../../context/TenantThemeContext";
import { Card } from "../../components/ui/Card";
import { Button } from "../../components/ui/Button";
import { Input } from "../../components/ui/Input";
import { Badge, DashboardCard, LoadingSpinner, statusTone } from "../../components/common/UI";
import type { ApiEnvelope } from "../../types/saas";

interface ReportData {
  summary: {
    totalRevenue: number;
    pendingRevenue: number;
    totalPayments: number;
    newMembers: number;
    totalCheckIns: number;
    activeMemberships: number;
    expiredMemberships: number;
    cancelledMemberships: number;
  };
  monthlySeries: Array<{
    month: string;
    revenue: number;
    newMembers: number;
    checkIns: number;
  }>;
  paymentsByMethod: Array<{ method: string; amount: number }>;
  trainerPerformance: Array<{
    id: string;
    name: string;
    specialization: string;
    status: string;
    assignedMembers: number;
    scheduledSessions: number;
  }>;
}

export default function ReportsPage() {
  const { branding } = useTenantTheme();
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");

  const { data, isLoading } = useQuery({
    queryKey: ["reports-overview", from, to],
    queryFn: async () => {
      const res = await apiClient.get<ApiEnvelope<ReportData>>("/reports/overview", {
        params: {
          ...(from ? { from } : {}),
          ...(to ? { to } : {}),
        },
      });
      return res.data.data;
    },
  });

  const handleExportCsv = async () => {
    try {
      const res = await apiClient.get("/reports/export/payments", {
        params: { ...(from ? { from } : {}), ...(to ? { to } : {}) },
        responseType: "blob",
      });
      const url = URL.createObjectURL(new Blob([res.data], { type: "text/csv" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = "payments-report.csv";
      a.click();
      URL.revokeObjectURL(url);
      toast.success("CSV report downloaded");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to export CSV");
    }
  };

  if (isLoading || !data) return <LoadingSpinner label="Generating reports..." />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Reports & Analytics</h1>
          <p className="text-sm text-[var(--brand-muted)]">
            Tenant-scoped revenue, growth, attendance, and trainer performance reports.
          </p>
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <div className="w-40">
            <Input type="date" label="From" value={from} onChange={(e) => setFrom(e.target.value)} />
          </div>
          <div className="w-40">
            <Input type="date" label="To" value={to} onChange={(e) => setTo(e.target.value)} />
          </div>
          <Button onClick={handleExportCsv}>
            <Download className="w-4 h-4" /> Export CSV
          </Button>
        </div>
      </div>

      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <DashboardCard
          title="Collected Revenue"
          value={`$${data.summary.totalRevenue.toLocaleString()}`}
          subtitle={`Pending: $${data.summary.pendingRevenue.toLocaleString()}`}
          icon={<span className="font-bold">$</span>}
        />
        <DashboardCard
          title="New Members"
          value={data.summary.newMembers}
          icon={<span className="font-bold">+</span>}
        />
        <DashboardCard
          title="Total Check-Ins"
          value={data.summary.totalCheckIns}
          icon={<span className="font-bold">✓</span>}
        />
        <DashboardCard
          title="Active vs Expired"
          value={`${data.summary.activeMemberships} / ${data.summary.expiredMemberships}`}
          icon={<span className="font-bold">%</span>}
        />
      </div>

      <div className="grid lg:grid-cols-2 gap-6">
        <Card>
          <h2 className="text-base font-semibold mb-4">Monthly Revenue</h2>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data.monthlySeries}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.15)" />
                <XAxis dataKey="month" stroke="#94a3b8" fontSize={12} />
                <YAxis stroke="#94a3b8" fontSize={12} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: branding.surface_color,
                    border: "1px solid rgba(148,163,184,0.2)",
                    borderRadius: 12,
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="revenue"
                  stroke={branding.primary_color}
                  fill={branding.primary_color}
                  fillOpacity={0.2}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card>
          <h2 className="text-base font-semibold mb-4">Check-Ins & Member Growth</h2>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.monthlySeries}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.15)" />
                <XAxis dataKey="month" stroke="#94a3b8" fontSize={12} />
                <YAxis stroke="#94a3b8" fontSize={12} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: branding.surface_color,
                    border: "1px solid rgba(148,163,184,0.2)",
                    borderRadius: 12,
                  }}
                />
                <Bar dataKey="checkIns" name="Check-ins" fill={branding.primary_color} radius={[6, 6, 0, 0]} />
                <Bar dataKey="newMembers" name="New Members" fill={branding.accent_color} radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>

      <Card>
        <h2 className="text-base font-semibold mb-4">Trainer Performance</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[var(--brand-border)] text-left text-xs uppercase text-[var(--brand-muted)]">
                <th className="py-2.5 pr-4">Trainer</th>
                <th className="py-2.5 px-4">Specialization</th>
                <th className="py-2.5 px-4 text-center">Assigned Members</th>
                <th className="py-2.5 px-4 text-center">Scheduled Sessions</th>
                <th className="py-2.5 pl-4">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--brand-border)]">
              {data.trainerPerformance.map((t) => (
                <tr key={t.id}>
                  <td className="py-3 pr-4 font-medium">{t.name}</td>
                  <td className="py-3 px-4 text-[var(--brand-muted)]">{t.specialization}</td>
                  <td className="py-3 px-4 text-center">{t.assignedMembers}</td>
                  <td className="py-3 px-4 text-center">{t.scheduledSessions}</td>
                  <td className="py-3 pl-4">
                    <Badge tone={statusTone(t.status)}>{t.status}</Badge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
