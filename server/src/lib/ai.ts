import OpenAI from "openai";
import { env } from "../config/env";
import { AppError } from "../utils/AppError";
import { TrainingPlan, UserProfile } from "../../types";

export async function generateTrainingPlan(
  profile: UserProfile | Record<string, unknown>
): Promise<Omit<TrainingPlan, "id" | "userId" | "version" | "createdAt">> {
  const normalizedProfile: UserProfile = {
    goal: String(profile.goal || "bulk"),
    experience: String(profile.experience || "intermediate"),
    days_per_week: Number(profile.days_per_week || 4),
    session_length: Number(profile.session_length || 60),
    equipment: String(profile.equipment || "full_gym"),
    injuries: profile.injuries ? String(profile.injuries) : null,
    preferred_split: String(profile.preferred_split || "upper_lower"),
  };

  if (!env.openRouterKey) {
    throw AppError.badRequest(
      "AI workout generation requires OPEN_ROUTER_KEY to be configured on the server."
    );
  }

  const openai = new OpenAI({
    apiKey: env.openRouterKey,
    baseURL: "https://openrouter.ai/api/v1",
    defaultHeaders: {
      "HTTP-Referer": env.clientUrl,
      "X-Title": "MultiGym AI Plan Generator",
    },
  });

  const prompt = buildPrompt(normalizedProfile);

  const completion = await openai.chat.completions.create({
    model: env.openRouterModel,
    messages: [
      {
        role: "system",
        content:
          "You are an expert fitness trainer and program designer. Respond with valid JSON only. Do not include markdown fences or extra commentary.",
      },
      { role: "user", content: prompt },
    ],
    temperature: 0.7,
    response_format: { type: "json_object" },
  });

  const content = completion.choices[0]?.message?.content;
  if (!content) {
    throw new AppError("AI provider returned an empty response.", 502, "AI_EMPTY_RESPONSE");
  }

  const planData = JSON.parse(content);
  return formatPlanResponse(planData, normalizedProfile);
}

function formatPlanResponse(
  aiResponse: Record<string, any>,
  profile: UserProfile
): Omit<TrainingPlan, "id" | "userId" | "version" | "createdAt"> {
  return {
    overview: {
      goal: aiResponse.overview?.goal || `Customized ${profile.goal} program`,
      frequency:
        aiResponse.overview?.frequency || `${profile.days_per_week} days per week`,
      split: aiResponse.overview?.split || profile.preferred_split,
      notes:
        aiResponse.overview?.notes ||
        "Follow the program consistently for best results.",
    },
    weeklySchedule: (aiResponse.weeklySchedule || []).map((day: any) => ({
      day: day.day || "Day",
      focus: day.focus || "Full Body",
      exercises: (day.exercises || []).map((ex: any) => ({
        name: ex.name || "Exercise",
        sets: Number(ex.sets || 3),
        reps: String(ex.reps || "8-12"),
        rest: String(ex.rest || "60-90 sec"),
        rpe: Number(ex.rpe || 7),
        notes: ex.notes,
        alternatives: ex.alternatives,
      })),
    })),
    progression:
      aiResponse.progression ||
      "Increase weight by 2.5-5lbs when you can complete all sets with good form.",
  };
}

function buildPrompt(profile: UserProfile): string {
  return `Create a personalized ${profile.days_per_week}-day per week training plan:
Goal: ${profile.goal}
Experience Level: ${profile.experience}
Session Length: ${profile.session_length} minutes
Equipment: ${profile.equipment}
Preferred Split: ${profile.preferred_split}
${profile.injuries ? `Injuries/Limitations: ${profile.injuries}` : ""}

Return ONLY JSON matching:
{
  "overview": { "goal": "...", "frequency": "...", "split": "...", "notes": "..." },
  "weeklySchedule": [
    {
      "day": "Monday",
      "focus": "Upper Body",
      "exercises": [
        { "name": "...", "sets": 4, "reps": "6-8", "rest": "2 min", "rpe": 8, "notes": "...", "alternatives": ["..."] }
      ]
    }
  ],
  "progression": "..."
}`;
}
