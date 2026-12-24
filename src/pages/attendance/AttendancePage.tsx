import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import { ClipboardCheck, LogIn, LogOut } from "lucide-react";
import { toast } from "sonner";
import { apiClient } from "../../services/api";
import { Card } from "../../components/ui/Card";
import { Button } from "../../components/ui/Button";
import { Input } from "../../components/ui/Input";
import { Select } from "../../components/ui/Select";
import { Badge, EmptyState, LoadingSpinner } from "../../components/common/UI";
import type { ApiEnvelope, AttendanceRecord, MemberRecord } from "../../types/saas";

export default function AttendancePage() {
  const qc = useQueryClient();
  const [date, setDate] = useState(format(new Date(), "yyyy-MM-dd"));
  const [selectedMemberId, setSelectedMemberId] = useState("");

  const { data: records = [], isLoading } = useQuery({
    queryKey: ["attendance", date],
    queryFn: async () => {
      const res = await apiClient.get<ApiEnvelope<AttendanceRecord[]>>("/attendance", {
        params: { date },
      });
      return res.data.data;
    },
  });

  const { data: members = [] } = useQuery({
    queryKey: ["members-all"],
    queryFn: async () => {
      const res = await apiClient.get<ApiEnvelope<MemberRecord[]>>("/members", {
        params: { limit: 100, status: "ACTIVE" },
      });
      return res.data.data;
    },
  });

  const checkInMutation = useMutation({
    mutationFn: () =>
      apiClient.post("/attendance/check-in", { member_id: selectedMemberId }),
    onSuccess: () => {
      toast.success("Member checked in!");
      setSelectedMemberId("");
      qc.invalidateQueries({ queryKey: ["attendance"] });
      qc.invalidateQueries({ queryKey: ["dashboard-stats"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const checkOutMutation = useMutation({
    mutationFn: (attendance_id: string) =>
      apiClient.post("/attendance/check-out", { attendance_id }),
    onSuccess: () => {
      toast.success("Member checked out!");
      qc.invalidateQueries({ queryKey: ["attendance"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Attendance</h1>
          <p className="text-sm text-[var(--brand-muted)]">
            Record front-desk check-ins and check-outs with duplicate prevention.
          </p>
        </div>
        <div className="w-44">
          <Input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
        </div>
      </div>

      <Card>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (selectedMemberId) checkInMutation.mutate();
          }}
          className="flex flex-col sm:flex-row gap-3 items-end"
        >
          <Select
            label="Quick Member Check-In"
            value={selectedMemberId}
            onChange={(e) => setSelectedMemberId(e.target.value)}
            options={[
              { value: "", label: "Select an active member..." },
              ...members.map((m) => ({
                value: m.id,
                label: `${m.full_name} (${m.member_code || m.email})`,
              })),
            ]}
          />
          <Button type="submit" disabled={!selectedMemberId || checkInMutation.isPending}>
            <LogIn className="w-4 h-4" /> Check In
          </Button>
        </form>
      </Card>

      <Card>
        <h2 className="text-base font-semibold mb-4">
          Attendance Log — {format(new Date(date), "MMMM d, yyyy")}
        </h2>
        {isLoading ? (
          <LoadingSpinner />
        ) : !records.length ? (
          <EmptyState
            icon={<ClipboardCheck className="w-6 h-6" />}
            title="No check-ins recorded"
            description="Check in a member above to start tracking daily attendance."
          />
        ) : (
          <div className="overflow-x-auto -mx-5 px-5">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[var(--brand-border)] text-left text-xs uppercase text-[var(--brand-muted)]">
                  <th className="py-3 pr-4">Member</th>
                  <th className="py-3 px-4">Check-In</th>
                  <th className="py-3 px-4">Check-Out</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 pl-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--brand-border)]">
                {records.map((r) => (
                  <tr key={r.id}>
                    <td className="py-3 pr-4">
                      <p className="font-medium">{r.member?.full_name}</p>
                      <p className="text-xs text-[var(--brand-muted)]">{r.member?.member_code}</p>
                    </td>
                    <td className="py-3 px-4">{format(new Date(r.check_in_at), "HH:mm")}</td>
                    <td className="py-3 px-4 text-[var(--brand-muted)]">
                      {r.check_out_at ? format(new Date(r.check_out_at), "HH:mm") : "—"}
                    </td>
                    <td className="py-3 px-4">
                      <Badge tone={r.check_out_at ? "neutral" : "success"}>
                        {r.check_out_at ? "Completed" : "In Gym"}
                      </Badge>
                    </td>
                    <td className="py-3 pl-4 text-right">
                      {!r.check_out_at && (
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => checkOutMutation.mutate(r.id)}
                          disabled={checkOutMutation.isPending}
                        >
                          <LogOut className="w-3.5 h-3.5" /> Check Out
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
