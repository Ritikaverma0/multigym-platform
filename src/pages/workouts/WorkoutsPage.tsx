import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Dumbbell, Plus, Sparkles, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { apiClient } from "../../services/api";
import { useAuth } from "../../context/AuthContext";
import { Card } from "../../components/ui/Card";
import { Button } from "../../components/ui/Button";
import { Input } from "../../components/ui/Input";
import { Select } from "../../components/ui/Select";
import { PlanDisplay } from "../../components/plan/PlanDisplay";
import { Badge, EmptyState, LoadingSpinner, Modal } from "../../components/common/UI";
import type { ApiEnvelope, MemberRecord, WorkoutPlanRecord } from "../../types/saas";
import type { DaySchedule } from "../../types";

export default function WorkoutsPage() {
  const qc = useQueryClient();
  const { hasPermission } = useAuth();
  const canWrite = hasPermission("workouts:write");

  const [tab, setTab] = useState<"plans" | "ai">("plans");
  const [planModal, setPlanModal] = useState(false);
  const [assignModal, setAssignModal] = useState<string | null>(null);

  const [planForm, setPlanForm] = useState({
    name: "",
    goal: "strength",
    difficulty: "intermediate",
    duration_weeks: "6",
    description: "",
    exerciseName: "Barbell Squat",
    sets: "4",
    reps: "6-8",
  });

  const [assignMemberId, setAssignMemberId] = useState("");
  const [aiProfile, setAiProfile] = useState({
    goal: "bulk",
    experience: "intermediate",
    daysPerWeek: "4",
    sessionLength: "60",
    equipment: "full_gym",
    preferredSplit: "upper_lower",
    injuries: "",
  });

  const { data: plans = [], isLoading } = useQuery({
    queryKey: ["workout-plans"],
    queryFn: async () => {
      const res = await apiClient.get<ApiEnvelope<WorkoutPlanRecord[]>>("/workouts/plans");
      return res.data.data;
    },
  });

  const { data: members = [] } = useQuery({
    queryKey: ["members-all"],
    enabled: canWrite,
    queryFn: async () => {
      const res = await apiClient.get<ApiEnvelope<MemberRecord[]>>("/members", {
        params: { limit: 100 },
      });
      return res.data.data;
    },
  });

  const { data: aiPlan } = useQuery({
    queryKey: ["ai-plan-current"],
    retry: false,
    queryFn: async () => {
      const res = await apiClient.get<
        ApiEnvelope<{
          id: string;
          version: number;
          planJson: { weeklySchedule: DaySchedule[]; overview?: { goal?: string; notes?: string } };
        }>
      >("/plan/current");
      return res.data.data;
    },
  });

  const createPlanMutation = useMutation({
    mutationFn: () =>
      apiClient.post("/workouts/plans", {
        name: planForm.name,
        goal: planForm.goal,
        difficulty: planForm.difficulty,
        duration_weeks: Number(planForm.duration_weeks),
        description: planForm.description || null,
        exercises: planForm.exerciseName
          ? [
              {
                day_label: "Day 1",
                name: planForm.exerciseName,
                sets: Number(planForm.sets),
                reps: planForm.reps,
                rest_seconds: 90,
              },
            ]
          : [],
      }),
    onSuccess: () => {
      toast.success("Workout plan created");
      setPlanModal(false);
      setPlanForm({ ...planForm, name: "", description: "" });
      qc.invalidateQueries({ queryKey: ["workout-plans"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const assignMutation = useMutation({
    mutationFn: () =>
      apiClient.post("/workouts/assignments", {
        member_id: assignMemberId,
        workout_plan_id: assignModal,
      }),
    onSuccess: () => {
      toast.success("Workout assigned to member!");
      setAssignModal(null);
      setAssignMemberId("");
      qc.invalidateQueries({ queryKey: ["workout-plans"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const generateAiMutation = useMutation({
    mutationFn: async () => {
      await apiClient.post("/profile", {
        ...aiProfile,
        daysPerWeek: Number(aiProfile.daysPerWeek),
        sessionLength: Number(aiProfile.sessionLength),
      });
      return apiClient.post("/plan/generate");
    },
    onSuccess: () => {
      toast.success("AI workout plan generated!");
      qc.invalidateQueries({ queryKey: ["ai-plan-current"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Workouts & AI Planner</h1>
          <p className="text-sm text-[var(--brand-muted)]">
            Build structured workout programs, assign them to members, or generate AI drafts.
          </p>
        </div>
        <div className="flex gap-2">
          <Button
            variant={tab === "plans" ? "primary" : "secondary"}
            onClick={() => setTab("plans")}
          >
            <Dumbbell className="w-4 h-4" /> Programs
          </Button>
          <Button
            variant={tab === "ai" ? "primary" : "secondary"}
            onClick={() => setTab("ai")}
          >
            <Sparkles className="w-4 h-4" /> AI Generator
          </Button>
          {canWrite && tab === "plans" && (
            <Button onClick={() => setPlanModal(true)}>
              <Plus className="w-4 h-4" /> New Plan
            </Button>
          )}
        </div>
      </div>

      {tab === "plans" ? (
        isLoading ? (
          <LoadingSpinner />
        ) : !plans.length ? (
          <EmptyState
            icon={<Dumbbell className="w-6 h-6" />}
            title="No workout plans yet"
            description="Create a workout template and assign it to your gym members."
            action={canWrite ? <Button onClick={() => setPlanModal(true)}>Create Plan</Button> : undefined}
          />
        ) : (
          <div className="grid lg:grid-cols-2 gap-5">
            {plans.map((p) => (
              <Card key={p.id} className="space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="text-lg font-bold">{p.name}</h3>
                    <p className="text-xs text-[var(--brand-muted)] capitalize">
                      {p.goal} · {p.difficulty} · {p.duration_weeks} weeks
                    </p>
                  </div>
                  <Badge tone="info">{p._count?.assignments || 0} assigned</Badge>
                </div>

                {p.description && (
                  <p className="text-sm text-[var(--brand-muted)]">{p.description}</p>
                )}

                <div className="space-y-1.5">
                  {p.exercises.slice(0, 5).map((ex, i) => (
                    <div
                      key={ex.id || i}
                      className="flex items-center justify-between text-xs p-2.5 rounded-lg bg-[var(--brand-bg)]"
                    >
                      <span>
                        <strong className="text-[var(--brand-primary)]">{ex.day_label}:</strong>{" "}
                        {ex.name}
                      </span>
                      <span className="text-[var(--brand-muted)]">
                        {ex.sets} × {ex.reps}
                      </span>
                    </div>
                  ))}
                </div>

                {canWrite && (
                  <div className="pt-2 border-t border-[var(--brand-border)]">
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => setAssignModal(p.id)}
                    >
                      <UserPlus className="w-3.5 h-3.5" /> Assign to Member
                    </Button>
                  </div>
                )}
              </Card>
            ))}
          </div>
        )
      ) : (
        <div className="space-y-6">
          <Card>
            <h2 className="text-base font-semibold mb-1">Optional AI Training Plan Generator</h2>
            <p className="text-xs text-[var(--brand-muted)] mb-4">
              Preserved & tenant-secured from the starter repository. Requires <code>OPEN_ROUTER_KEY</code> in the backend `.env`.
            </p>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                generateAiMutation.mutate();
              }}
              className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4"
            >
              <Select
                label="Goal"
                value={aiProfile.goal}
                onChange={(e) => setAiProfile({ ...aiProfile, goal: e.target.value })}
                options={[
                  { value: "bulk", label: "Build Muscle" },
                  { value: "cut", label: "Fat Loss" },
                  { value: "recomp", label: "Body Recomposition" },
                  { value: "strength", label: "Strength" },
                  { value: "endurance", label: "Endurance" },
                ]}
              />
              <Select
                label="Experience"
                value={aiProfile.experience}
                onChange={(e) => setAiProfile({ ...aiProfile, experience: e.target.value })}
                options={[
                  { value: "beginner", label: "Beginner" },
                  { value: "intermediate", label: "Intermediate" },
                  { value: "advanced", label: "Advanced" },
                ]}
              />
              <Select
                label="Days / Week"
                value={aiProfile.daysPerWeek}
                onChange={(e) => setAiProfile({ ...aiProfile, daysPerWeek: e.target.value })}
                options={[
                  { value: "3", label: "3 days" },
                  { value: "4", label: "4 days" },
                  { value: "5", label: "5 days" },
                  { value: "6", label: "6 days" },
                ]}
              />
              <Select
                label="Equipment"
                value={aiProfile.equipment}
                onChange={(e) => setAiProfile({ ...aiProfile, equipment: e.target.value })}
                options={[
                  { value: "full_gym", label: "Full Gym" },
                  { value: "home", label: "Home Gym" },
                  { value: "dumbbells", label: "Dumbbells Only" },
                ]}
              />
              <Select
                label="Split"
                value={aiProfile.preferredSplit}
                onChange={(e) => setAiProfile({ ...aiProfile, preferredSplit: e.target.value })}
                options={[
                  { value: "upper_lower", label: "Upper / Lower" },
                  { value: "ppl", label: "Push / Pull / Legs" },
                  { value: "full_body", label: "Full Body" },
                ]}
              />
              <div className="flex items-end">
                <Button type="submit" className="w-full" disabled={generateAiMutation.isPending}>
                  <Sparkles className="w-4 h-4" />{" "}
                  {generateAiMutation.isPending ? "Generating..." : "Generate AI Plan"}
                </Button>
              </div>
            </form>
          </Card>

          {aiPlan?.planJson?.weeklySchedule && (
            <div>
              <h3 className="text-lg font-semibold mb-3">
                Generated AI Plan (v{aiPlan.version})
              </h3>
              <PlanDisplay weeklySchedule={aiPlan.planJson.weeklySchedule} />
            </div>
          )}
        </div>
      )}

      <Modal open={planModal} onClose={() => setPlanModal(false)} title="Create Workout Plan">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createPlanMutation.mutate();
          }}
          className="space-y-4"
        >
          <Input label="Plan Name" required value={planForm.name} onChange={(e) => setPlanForm({ ...planForm, name: e.target.value })} />
          <div className="grid grid-cols-3 gap-3">
            <Input label="Goal" value={planForm.goal} onChange={(e) => setPlanForm({ ...planForm, goal: e.target.value })} />
            <Select
              label="Difficulty"
              value={planForm.difficulty}
              onChange={(e) => setPlanForm({ ...planForm, difficulty: e.target.value })}
              options={[
                { value: "beginner", label: "Beginner" },
                { value: "intermediate", label: "Intermediate" },
                { value: "advanced", label: "Advanced" },
              ]}
            />
            <Input label="Weeks" type="number" min="1" value={planForm.duration_weeks} onChange={(e) => setPlanForm({ ...planForm, duration_weeks: e.target.value })} />
          </div>
          <Input label="Description" value={planForm.description} onChange={(e) => setPlanForm({ ...planForm, description: e.target.value })} />
          <div className="grid grid-cols-3 gap-3 pt-2 border-t border-[var(--brand-border)]">
            <Input label="First Exercise" value={planForm.exerciseName} onChange={(e) => setPlanForm({ ...planForm, exerciseName: e.target.value })} />
            <Input label="Sets" type="number" value={planForm.sets} onChange={(e) => setPlanForm({ ...planForm, sets: e.target.value })} />
            <Input label="Reps" value={planForm.reps} onChange={(e) => setPlanForm({ ...planForm, reps: e.target.value })} />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setPlanModal(false)}>Cancel</Button>
            <Button type="submit" disabled={createPlanMutation.isPending}>Create Plan</Button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(assignModal)} onClose={() => setAssignModal(null)} title="Assign Workout to Member">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (assignMemberId) assignMutation.mutate();
          }}
          className="space-y-4"
        >
          <Select
            label="Select Member"
            required
            value={assignMemberId}
            onChange={(e) => setAssignMemberId(e.target.value)}
            options={[
              { value: "", label: "Choose member..." },
              ...members.map((m) => ({ value: m.id, label: m.full_name })),
            ]}
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setAssignModal(null)}>Cancel</Button>
            <Button type="submit" disabled={assignMutation.isPending}>Assign Workout</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
