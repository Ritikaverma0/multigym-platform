import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Calendar, Plus, UserCheck } from "lucide-react";
import { toast } from "sonner";
import { apiClient } from "../../services/api";
import { Card } from "../../components/ui/Card";
import { Button } from "../../components/ui/Button";
import { Input } from "../../components/ui/Input";
import { Select } from "../../components/ui/Select";
import { Badge, EmptyState, LoadingSpinner, Modal, statusTone } from "../../components/common/UI";
import type { ApiEnvelope, MemberRecord, TrainerRecord } from "../../types/saas";

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export default function TrainersPage() {
  const qc = useQueryClient();
  const [modalOpen, setModalOpen] = useState(false);
  const [scheduleTrainerId, setScheduleTrainerId] = useState<string | null>(null);
  const [form, setForm] = useState({
    full_name: "",
    email: "",
    phone: "",
    specialization: "",
    certifications: "",
    experience_years: "2",
  });
  const [schedForm, setSchedForm] = useState({
    title: "",
    member_id: "",
    day_of_week: "1",
    start_time: "09:00",
    end_time: "10:00",
    location: "Main Floor",
  });

  const { data: trainers = [], isLoading } = useQuery({
    queryKey: ["trainers"],
    queryFn: async () => {
      const res = await apiClient.get<ApiEnvelope<TrainerRecord[]>>("/trainers");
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

  const createMutation = useMutation({
    mutationFn: () =>
      apiClient.post("/trainers", {
        ...form,
        experience_years: Number(form.experience_years),
      }),
    onSuccess: () => {
      toast.success("Trainer added");
      setModalOpen(false);
      setForm({ full_name: "", email: "", phone: "", specialization: "", certifications: "", experience_years: "2" });
      qc.invalidateQueries({ queryKey: ["trainers"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const addScheduleMutation = useMutation({
    mutationFn: () =>
      apiClient.post(`/trainers/${scheduleTrainerId}/schedules`, {
        ...schedForm,
        day_of_week: Number(schedForm.day_of_week),
        member_id: schedForm.member_id || null,
      }),
    onSuccess: () => {
      toast.success("Training session scheduled");
      setScheduleTrainerId(null);
      qc.invalidateQueries({ queryKey: ["trainers"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  if (isLoading) return <LoadingSpinner />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Trainers & Schedules</h1>
          <p className="text-sm text-[var(--brand-muted)]">
            Manage coaches, assigned members, and weekly training schedules.
          </p>
        </div>
        <Button onClick={() => setModalOpen(true)}>
          <Plus className="w-4 h-4" /> Add Trainer
        </Button>
      </div>

      {!trainers.length ? (
        <EmptyState
          icon={<UserCheck className="w-6 h-6" />}
          title="No trainers yet"
          description="Add your gym coaches to assign members and schedule sessions."
          action={<Button onClick={() => setModalOpen(true)}>Add Trainer</Button>}
        />
      ) : (
        <div className="grid lg:grid-cols-2 gap-5">
          {trainers.map((t) => (
            <Card key={t.id} className="space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-lg font-bold">{t.full_name}</h3>
                  <p className="text-xs text-[var(--brand-primary)]">
                    {t.specialization || "General Fitness"} · {t.experience_years} yrs exp
                  </p>
                  <p className="text-xs text-[var(--brand-muted)] mt-1">{t.email}</p>
                </div>
                <Badge tone={statusTone(t.status)}>{t.status}</Badge>
              </div>

              <div className="flex items-center justify-between text-xs px-3 py-2 rounded-xl bg-[var(--brand-bg)] border border-[var(--brand-border)]">
                <span>Assigned Members: <strong>{t._count?.assigned_members || 0}</strong></span>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setScheduleTrainerId(t.id)}
                >
                  <Calendar className="w-3.5 h-3.5" /> Add Schedule
                </Button>
              </div>

              {t.training_schedules && t.training_schedules.length > 0 && (
                <div className="space-y-2">
                  <p className="text-xs font-semibold uppercase text-[var(--brand-muted)]">
                    Weekly Schedule
                  </p>
                  {t.training_schedules.map((s) => (
                    <div
                      key={s.id}
                      className="flex items-center justify-between text-xs p-2.5 rounded-lg bg-[var(--brand-bg)]"
                    >
                      <span>
                        <strong>{DAYS[s.day_of_week]}</strong> · {s.start_time}–{s.end_time} — {s.title}
                      </span>
                      <span className="text-[var(--brand-muted)]">
                        {s.member?.full_name || "Group"}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          ))}
        </div>
      )}

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Add Trainer">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createMutation.mutate();
          }}
          className="space-y-4"
        >
          <Input label="Full Name" required value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} />
          <Input label="Email" type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
          <div className="grid grid-cols-2 gap-4">
            <Input label="Phone" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
            <Input label="Experience (Years)" type="number" min="0" value={form.experience_years} onChange={(e) => setForm({ ...form, experience_years: e.target.value })} />
          </div>
          <Input label="Specialization" value={form.specialization} onChange={(e) => setForm({ ...form, specialization: e.target.value })} />
          <Input label="Certifications" value={form.certifications} onChange={(e) => setForm({ ...form, certifications: e.target.value })} />
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={createMutation.isPending}>Add Trainer</Button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(scheduleTrainerId)} onClose={() => setScheduleTrainerId(null)} title="Add Training Schedule">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            addScheduleMutation.mutate();
          }}
          className="space-y-4"
        >
          <Input label="Session Title" required value={schedForm.title} onChange={(e) => setSchedForm({ ...schedForm, title: e.target.value })} placeholder="Strength PT Session" />
          <div className="grid grid-cols-3 gap-3">
            <Select
              label="Day"
              value={schedForm.day_of_week}
              onChange={(e) => setSchedForm({ ...schedForm, day_of_week: e.target.value })}
              options={DAYS.map((d, i) => ({ value: String(i), label: d }))}
            />
            <Input label="Start" type="time" value={schedForm.start_time} onChange={(e) => setSchedForm({ ...schedForm, start_time: e.target.value })} />
            <Input label="End" type="time" value={schedForm.end_time} onChange={(e) => setSchedForm({ ...schedForm, end_time: e.target.value })} />
          </div>
          <Select
            label="Member (optional)"
            value={schedForm.member_id}
            onChange={(e) => setSchedForm({ ...schedForm, member_id: e.target.value })}
            options={[
              { value: "", label: "Open / Group Session" },
              ...members.map((m) => ({ value: m.id, label: m.full_name })),
            ]}
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setScheduleTrainerId(null)}>Cancel</Button>
            <Button type="submit" disabled={addScheduleMutation.isPending}>Save Schedule</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
