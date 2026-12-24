export type RoleCode =
  | "SUPER_ADMIN"
  | "GYM_OWNER"
  | "GYM_ADMIN"
  | "TRAINER"
  | "RECEPTIONIST"
  | "MEMBER";

export interface TenantBranding {
  id?: string;
  tenant_id?: string;
  gym_name: string;
  logo_url: string | null;
  favicon_url: string | null;
  primary_color: string;
  secondary_color: string;
  accent_color: string;
  background_color: string;
  surface_color: string;
  text_color: string;
  login_background_url: string | null;
  login_welcome_message: string;
  contact_email: string | null;
  phone_number: string | null;
  address: string | null;
  website_url: string | null;
}

export interface TenantDomain {
  id: string;
  tenant_id: string;
  domain: string;
  is_custom: boolean;
  is_primary: boolean;
  is_verified: boolean;
  verification_token?: string | null;
  created_at: string;
}

export interface TenantSummary {
  id: string;
  name: string;
  slug: string;
  status: "ACTIVE" | "TRIAL" | "SUSPENDED" | "INACTIVE";
  currency: string;
  timezone: string;
  branding: TenantBranding | null;
}

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  phone: string | null;
  avatarUrl: string | null;
  status: string;
  tenantId: string | null;
  roles: RoleCode[];
  permissions: string[];
  memberId: string | null;
  trainerId: string | null;
  tenant: TenantSummary | null;
}

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface ApiEnvelope<T> {
  success: boolean;
  message?: string;
  data: T;
  meta?: PaginationMeta;
  error?: {
    code: string;
    message: string;
    details?: unknown;
  };
}

export interface MemberRecord {
  id: string;
  tenant_id: string;
  user_id: string | null;
  member_code: string | null;
  full_name: string;
  email: string;
  phone: string | null;
  date_of_birth: string | null;
  gender: "MALE" | "FEMALE" | "OTHER" | "PREFER_NOT_TO_SAY" | null;
  address: string | null;
  emergency_contact: string | null;
  photo_url: string | null;
  joining_date: string;
  status: "ACTIVE" | "INACTIVE" | "SUSPENDED";
  notes: string | null;
  assigned_trainer_id: string | null;
  assigned_trainer?: { id: string; full_name: string; email?: string; specialization?: string | null } | null;
  memberships?: Array<{
    id: string;
    start_date: string;
    end_date: string;
    price_paid: string | number;
    status: string;
    plan: { id: string; name: string; price: string | number; duration_days?: number };
  }>;
  payments?: PaymentRecord[];
  attendance?: AttendanceRecord[];
  workout_assignments?: WorkoutAssignmentRecord[];
  workout_progress?: WorkoutProgressRecord[];
  created_at: string;
}

export interface TrainerRecord {
  id: string;
  full_name: string;
  email: string;
  phone: string | null;
  specialization: string | null;
  certifications: string | null;
  experience_years: number;
  bio: string | null;
  photo_url: string | null;
  status: "ACTIVE" | "INACTIVE" | "SUSPENDED";
  assigned_members?: Array<{ id: string; full_name: string; status: string }>;
  training_schedules?: Array<{
    id: string;
    title: string;
    day_of_week: number;
    start_time: string;
    end_time: string;
    location: string | null;
    member?: { id: string; full_name: string } | null;
  }>;
  _count?: { assigned_members: number; training_schedules: number };
}

export interface MembershipPlanRecord {
  id: string;
  name: string;
  description: string | null;
  duration_days: number;
  price: string | number;
  currency: string;
  features: string[] | null;
  is_active: boolean;
  _count?: { member_memberships: number };
}

export interface MemberMembershipRecord {
  id: string;
  member_id: string;
  plan_id: string;
  start_date: string;
  end_date: string;
  price_paid: string | number;
  status: "PENDING" | "ACTIVE" | "EXPIRED" | "CANCELLED";
  notes: string | null;
  member: { id: string; full_name: string; email: string; member_code: string | null };
  plan: { id: string; name: string; duration_days: number; price: string | number };
}

export interface AttendanceRecord {
  id: string;
  member_id: string;
  check_in_at: string;
  check_out_at: string | null;
  notes: string | null;
  member?: { id: string; full_name: string; email?: string; member_code: string | null };
  recorder?: { id: string; full_name: string } | null;
}

export interface PaymentRecord {
  id: string;
  member_id: string;
  amount: string | number;
  currency: string;
  method: "CASH" | "CARD" | "BANK_TRANSFER" | "UPI" | "ONLINE" | "OTHER";
  status: "PENDING" | "COMPLETED" | "FAILED" | "REFUNDED";
  reference: string | null;
  description: string | null;
  gateway_provider: string | null;
  paid_at: string | null;
  created_at: string;
  member?: { id: string; full_name: string; email: string; member_code: string | null };
  invoice?: { id: string; invoice_number: string; status: string; total_amount?: string | number } | null;
}

export interface InvoiceRecord {
  id: string;
  invoice_number: string;
  subtotal: string | number;
  tax_amount: string | number;
  total_amount: string | number;
  currency: string;
  status: string;
  issued_at: string;
  line_items: Array<{ label: string; qty: number; amount: number }> | null;
  member: { id: string; full_name: string; email: string; address: string | null };
  payment: { id: string; method: string; status: string; reference: string | null } | null;
}

export interface ExerciseItem {
  id?: string;
  day_label: string;
  order_index: number;
  name: string;
  muscle_group?: string | null;
  sets: number;
  reps: string;
  rest_seconds: number;
  rpe?: number | null;
  notes?: string | null;
}

export interface WorkoutPlanRecord {
  id: string;
  name: string;
  description: string | null;
  goal: string;
  difficulty: string;
  duration_weeks: number;
  is_template: boolean;
  exercises: ExerciseItem[];
  creator?: { id: string; full_name: string } | null;
  _count?: { assignments: number };
}

export interface WorkoutAssignmentRecord {
  id: string;
  member_id: string;
  workout_plan_id: string;
  start_date: string;
  end_date: string | null;
  status: string;
  notes: string | null;
  member?: { id: string; full_name: string; member_code: string | null };
  workout_plan: WorkoutPlanRecord;
}

export interface WorkoutProgressRecord {
  id: string;
  member_id: string;
  completed_at: string;
  sets_done: number | null;
  reps_done: string | null;
  weight_kg: string | number | null;
  body_weight_kg: string | number | null;
  duration_min: number | null;
  notes: string | null;
  member?: { id: string; full_name: string };
  exercise?: { id: string; name: string; muscle_group: string | null } | null;
}
