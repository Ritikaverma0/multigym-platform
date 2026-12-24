import bcrypt from "bcrypt";
import { execute, newId, pool, queryOne, toSqlDate } from "../config/db";
import {
  PERMISSION_DEFINITIONS,
  ROLE_LABELS,
  ROLE_PERMISSIONS_MAP,
  type RoleCodeType,
} from "../config/permissions";

const DEMO_PASSWORD = "Password123!";
const SUPER_ADMIN_EMAIL =
  process.env.SEED_SUPER_ADMIN_EMAIL || "superadmin@gymflex.com";
const SUPER_ADMIN_PASSWORD =
  process.env.SEED_SUPER_ADMIN_PASSWORD || "ChangeMe123!";

function daysFromNow(days: number): Date {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d;
}

async function seedRolesAndPermissions(): Promise<Map<RoleCodeType, string>> {
  console.log("Seeding roles and permissions...");
  const permMap = new Map<string, string>();

  for (const def of PERMISSION_DEFINITIONS) {
    const existing = await queryOne<{ id: string }>(
      "SELECT id FROM permissions WHERE code = ?",
      [def.code]
    );
    if (existing) {
      await execute(
        "UPDATE permissions SET name = ?, module = ?, description = ? WHERE id = ?",
        [def.name, def.module, def.description, existing.id]
      );
      permMap.set(def.code, existing.id);
    } else {
      const id = newId();
      await execute(
        "INSERT INTO permissions (id, code, name, module, description) VALUES (?, ?, ?, ?, ?)",
        [id, def.code, def.name, def.module, def.description]
      );
      permMap.set(def.code, id);
    }
  }

  const roleMap = new Map<RoleCodeType, string>();
  for (const code of Object.keys(ROLE_LABELS) as RoleCodeType[]) {
    const meta = ROLE_LABELS[code];
    const existing = await queryOne<{ id: string }>(
      "SELECT id FROM roles WHERE code = ?",
      [code]
    );

    let roleId: string;
    if (existing) {
      roleId = existing.id;
      await execute(
        "UPDATE roles SET name = ?, description = ? WHERE id = ?",
        [meta.name, meta.description, roleId]
      );
    } else {
      roleId = newId();
      await execute(
        "INSERT INTO roles (id, code, name, description, is_system) VALUES (?, ?, ?, ?, 1)",
        [roleId, code, meta.name, meta.description]
      );
    }
    roleMap.set(code, roleId);

    for (const pCode of ROLE_PERMISSIONS_MAP[code]) {
      const pId = permMap.get(pCode);
      if (!pId) continue;
      await execute(
        "INSERT IGNORE INTO role_permissions (role_id, permission_id) VALUES (?, ?)",
        [roleId, pId]
      );
    }
  }

  return roleMap;
}

async function ensureUser(params: {
  email: string;
  password: string;
  fullName: string;
  tenantId: string | null;
  roleId: string;
}): Promise<string> {
  const email = params.email.toLowerCase();
  const existing = await queryOne<{ id: string }>(
    "SELECT id FROM users WHERE email = ?",
    [email]
  );

  let userId: string;
  if (existing) {
    userId = existing.id;
    await execute(
      "UPDATE users SET full_name = ?, tenant_id = ? WHERE id = ?",
      [params.fullName, params.tenantId, userId]
    );
  } else {
    userId = newId();
    const passwordHash = await bcrypt.hash(params.password, 10);
    await execute(
      "INSERT INTO users (id, tenant_id, email, password_hash, full_name, status) VALUES (?, ?, ?, ?, ?, 'ACTIVE')",
      [userId, params.tenantId, email, passwordHash, params.fullName]
    );
  }

  await execute(
    "INSERT IGNORE INTO user_roles (user_id, role_id) VALUES (?, ?)",
    [userId, params.roleId]
  );

  return userId;
}

async function seedTenantDemo(
  roleMap: Map<RoleCodeType, string>,
  config: {
    name: string;
    slug: string;
    subdomain: string;
    customDomain?: string;
    primaryColor: string;
    secondaryColor: string;
    accentColor: string;
    backgroundColor: string;
    surfaceColor: string;
    textColor: string;
    welcomeMessage: string;
    ownerName: string;
    ownerEmail: string;
    trainerName: string;
    trainerEmail: string;
    receptionName: string;
    receptionEmail: string;
    memberEmail: string;
    memberName: string;
    planPrice: number;
    saasPlan: string;
    saasPrice: number;
    members: Array<{ name: string; email: string; phone: string }>;
  }
) {
  console.log(`Seeding tenant: ${config.name}...`);

  let tenant = await queryOne<{ id: string }>(
    "SELECT id FROM tenants WHERE slug = ?",
    [config.slug]
  );
  if (tenant) {
    await execute(
      "UPDATE tenants SET name = ?, status = 'ACTIVE' WHERE id = ?",
      [config.name, tenant.id]
    );
  } else {
    const tenantId = newId();
    await execute(
      "INSERT INTO tenants (id, name, slug, status, contact_email, timezone, currency) VALUES (?, ?, ?, 'ACTIVE', ?, 'UTC', 'USD')",
      [tenantId, config.name, config.slug, config.ownerEmail]
    );
    tenant = { id: tenantId };
  }
  const tenantId = tenant.id;

  const existingSub = await queryOne<{ id: string }>(
    "SELECT id FROM tenant_domains WHERE domain = ?",
    [config.subdomain]
  );
  if (existingSub) {
    await execute(
      "UPDATE tenant_domains SET tenant_id = ?, is_primary = 1, is_verified = 1 WHERE id = ?",
      [tenantId, existingSub.id]
    );
  } else {
    await execute(
      "INSERT INTO tenant_domains (id, tenant_id, domain, is_custom, is_primary, is_verified) VALUES (?, ?, ?, 0, 1, 1)",
      [newId(), tenantId, config.subdomain]
    );
  }

  if (config.customDomain) {
    const existingCustom = await queryOne<{ id: string }>(
      "SELECT id FROM tenant_domains WHERE domain = ?",
      [config.customDomain]
    );
    if (!existingCustom) {
      await execute(
        "INSERT INTO tenant_domains (id, tenant_id, domain, is_custom, is_primary, is_verified) VALUES (?, ?, ?, 1, 0, 0)",
        [newId(), tenantId, config.customDomain]
      );
    }
  }

  const existingBranding = await queryOne<{ id: string }>(
    "SELECT id FROM tenant_branding WHERE tenant_id = ?",
    [tenantId]
  );
  if (existingBranding) {
    await execute(
      `UPDATE tenant_branding
       SET gym_name = ?, primary_color = ?, secondary_color = ?, accent_color = ?,
           background_color = ?, surface_color = ?, text_color = ?,
           login_welcome_message = ?, contact_email = ?
       WHERE tenant_id = ?`,
      [
        config.name,
        config.primaryColor,
        config.secondaryColor,
        config.accentColor,
        config.backgroundColor,
        config.surfaceColor,
        config.textColor,
        config.welcomeMessage,
        config.ownerEmail,
        tenantId,
      ]
    );
  } else {
    await execute(
      `INSERT INTO tenant_branding
        (id, tenant_id, gym_name, primary_color, secondary_color, accent_color,
         background_color, surface_color, text_color, login_welcome_message,
         contact_email, phone_number, address)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        newId(),
        tenantId,
        config.name,
        config.primaryColor,
        config.secondaryColor,
        config.accentColor,
        config.backgroundColor,
        config.surfaceColor,
        config.textColor,
        config.welcomeMessage,
        config.ownerEmail,
        "+1 (555) 010-2000",
        `123 Fitness Ave, ${config.name} HQ`,
      ]
    );
  }

  const existingPlatformSub = await queryOne<{ id: string }>(
    "SELECT id FROM platform_subscriptions WHERE tenant_id = ? LIMIT 1",
    [tenantId]
  );
  if (!existingPlatformSub) {
    await execute(
      `INSERT INTO platform_subscriptions
        (id, tenant_id, plan_name, monthly_price, billing_cycle, status, max_members, max_staff, current_period_start, current_period_end)
       VALUES (?, ?, ?, ?, 'MONTHLY', 'ACTIVE', 500, 30, ?, ?)`,
      [
        newId(),
        tenantId,
        config.saasPlan,
        config.saasPrice,
        daysFromNow(-10),
        daysFromNow(20),
      ]
    );
  }

  const ownerId = await ensureUser({
    email: config.ownerEmail,
    password: DEMO_PASSWORD,
    fullName: config.ownerName,
    tenantId,
    roleId: roleMap.get("GYM_OWNER")!,
  });

  const trainerUserId = await ensureUser({
    email: config.trainerEmail,
    password: DEMO_PASSWORD,
    fullName: config.trainerName,
    tenantId,
    roleId: roleMap.get("TRAINER")!,
  });

  await ensureUser({
    email: config.receptionEmail,
    password: DEMO_PASSWORD,
    fullName: config.receptionName,
    tenantId,
    roleId: roleMap.get("RECEPTIONIST")!,
  });

  const memberUserId = await ensureUser({
    email: config.memberEmail,
    password: DEMO_PASSWORD,
    fullName: config.memberName,
    tenantId,
    roleId: roleMap.get("MEMBER")!,
  });

  let trainer = await queryOne<{ id: string }>(
    "SELECT id FROM trainers WHERE tenant_id = ? AND email = ?",
    [tenantId, config.trainerEmail]
  );
  if (trainer) {
    await execute(
      "UPDATE trainers SET full_name = ?, user_id = ? WHERE id = ?",
      [config.trainerName, trainerUserId, trainer.id]
    );
  } else {
    const trainerId = newId();
    await execute(
      `INSERT INTO trainers
        (id, tenant_id, user_id, full_name, email, phone, specialization, certifications, experience_years, bio, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ACTIVE')`,
      [
        trainerId,
        tenantId,
        trainerUserId,
        config.trainerName,
        config.trainerEmail,
        "+1 (555) 201-3000",
        "Strength & Conditioning",
        "NASM-CPT, CSCS",
        6,
        `Head coach at ${config.name}.`,
      ]
    );
    trainer = { id: trainerId };
  }

  let monthlyPlan = await queryOne<{ id: string }>(
    "SELECT id FROM membership_plans WHERE tenant_id = ? AND name = ?",
    [tenantId, "Monthly Pro"]
  );
  if (monthlyPlan) {
    await execute("UPDATE membership_plans SET price = ? WHERE id = ?", [
      config.planPrice,
      monthlyPlan.id,
    ]);
  } else {
    const planId = newId();
    await execute(
      `INSERT INTO membership_plans (id, tenant_id, name, description, duration_days, price, currency, features, is_active)
       VALUES (?, ?, 'Monthly Pro', ?, 30, ?, 'USD', ?, 1)`,
      [
        planId,
        tenantId,
        "Full gym access including group classes and locker room.",
        config.planPrice,
        JSON.stringify([
          "Full Gym Access",
          "Group Classes",
          "Locker Room",
          "App Tracking",
        ]),
      ]
    );
    monthlyPlan = { id: planId };
  }

  const annualPlan = await queryOne<{ id: string }>(
    "SELECT id FROM membership_plans WHERE tenant_id = ? AND name = ?",
    [tenantId, "Annual Elite"]
  );
  if (annualPlan) {
    await execute("UPDATE membership_plans SET price = ? WHERE id = ?", [
      config.planPrice * 10,
      annualPlan.id,
    ]);
  } else {
    await execute(
      `INSERT INTO membership_plans (id, tenant_id, name, description, duration_days, price, currency, features, is_active)
       VALUES (?, ?, 'Annual Elite', ?, 365, ?, 'USD', ?, 1)`,
      [
        newId(),
        tenantId,
        "Best value annual plan with 2 personal training sessions/month.",
        config.planPrice * 10,
        JSON.stringify([
          "All Pro Features",
          "2 PT Sessions/Month",
          "Nutrition Guidance",
          "Priority Support",
        ]),
      ]
    );
  }

  const allMembers = [
    {
      name: config.memberName,
      email: config.memberEmail,
      phone: "+1 (555) 301-1001",
      userId: memberUserId,
    },
    ...config.members.map((m) => ({ ...m, userId: null as string | null })),
  ];

  const createdMemberIds: string[] = [];
  for (let i = 0; i < allMembers.length; i++) {
    const m = allMembers[i];
    let member = await queryOne<{ id: string }>(
      "SELECT id FROM members WHERE tenant_id = ? AND email = ?",
      [tenantId, m.email]
    );
    if (member) {
      await execute(
        "UPDATE members SET full_name = ?, assigned_trainer_id = ? WHERE id = ?",
        [m.name, trainer.id, member.id]
      );
    } else {
      const memberId = newId();
      await execute(
        `INSERT INTO members
          (id, tenant_id, user_id, assigned_trainer_id, member_code, full_name, email, phone, status, joining_date)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'ACTIVE', ?)`,
        [
          memberId,
          tenantId,
          m.userId,
          trainer.id,
          `${config.slug.toUpperCase().slice(0, 3)}-${String(i + 101)}`,
          m.name,
          m.email,
          m.phone,
          daysFromNow(-45 + i * 7),
        ]
      );
      member = { id: memberId };
    }
    createdMemberIds.push(member.id);

    const existingMembership = await queryOne<{ id: string }>(
      "SELECT id FROM member_memberships WHERE tenant_id = ? AND member_id = ? LIMIT 1",
      [tenantId, member.id]
    );
    if (!existingMembership) {
      const mmId = newId();
      await execute(
        `INSERT INTO member_memberships (id, tenant_id, member_id, plan_id, start_date, end_date, price_paid, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'ACTIVE')`,
        [
          mmId,
          tenantId,
          member.id,
          monthlyPlan.id,
          toSqlDate(daysFromNow(-15)),
          toSqlDate(daysFromNow(i === 2 ? 5 : 15 + i * 10)),
          config.planPrice,
        ]
      );

      const paymentId = newId();
      await execute(
        `INSERT INTO payments
          (id, tenant_id, member_id, membership_id, amount, currency, method, status, reference, gateway_provider, description, paid_at)
         VALUES (?, ?, ?, ?, ?, 'USD', ?, 'COMPLETED', ?, 'manual', 'Monthly Pro Membership', ?)`,
        [
          paymentId,
          tenantId,
          member.id,
          mmId,
          config.planPrice,
          i % 2 === 0 ? "CARD" : "UPI",
          `REF-${config.slug.toUpperCase().slice(0, 3)}-${i + 1001}`,
          daysFromNow(-15),
        ]
      );

      await execute(
        `INSERT INTO invoices
          (id, tenant_id, member_id, payment_id, invoice_number, subtotal, tax_amount, total_amount, currency, status, issued_at, line_items)
         VALUES (?, ?, ?, ?, ?, ?, 0, ?, 'USD', 'PAID', ?, ?)`,
        [
          newId(),
          tenantId,
          member.id,
          paymentId,
          `INV-${config.slug.toUpperCase().slice(0, 3)}-2026-${String(i + 1).padStart(4, "0")}`,
          config.planPrice,
          config.planPrice,
          daysFromNow(-15),
          JSON.stringify([
            { label: "Monthly Pro Membership", qty: 1, amount: config.planPrice },
          ]),
        ]
      );
    }

    const existingAttendance = await queryOne<{ id: string }>(
      "SELECT id FROM attendance WHERE tenant_id = ? AND member_id = ? LIMIT 1",
      [tenantId, member.id]
    );
    if (!existingAttendance && i < 2) {
      await execute(
        "INSERT INTO attendance (id, tenant_id, member_id, recorded_by, check_in_at) VALUES (?, ?, ?, ?, ?)",
        [newId(), tenantId, member.id, ownerId, new Date()]
      );
    }
  }

  const existingPlan = await queryOne<{ id: string }>(
    "SELECT id FROM workout_plans WHERE tenant_id = ? AND name = ? LIMIT 1",
    [tenantId, "Strength Foundations"]
  );
  if (!existingPlan && createdMemberIds[0]) {
    const wpId = newId();
    await execute(
      `INSERT INTO workout_plans (id, tenant_id, created_by, name, description, goal, difficulty, duration_weeks)
       VALUES (?, ?, ?, 'Strength Foundations', '4-day upper/lower progressive overload program.', 'strength', 'intermediate', 8)`,
      [wpId, tenantId, trainerUserId]
    );

    const ex1Id = newId();
    const exercises = [
      { id: ex1Id, day: "Day 1 - Upper", idx: 1, name: "Barbell Bench Press", group: "Chest", sets: 4, reps: "6-8", rest: 120, rpe: 8 },
      { id: newId(), day: "Day 1 - Upper", idx: 2, name: "Barbell Row", group: "Back", sets: 4, reps: "8-10", rest: 90, rpe: 8 },
      { id: newId(), day: "Day 2 - Lower", idx: 1, name: "Back Squat", group: "Legs", sets: 4, reps: "5-8", rest: 150, rpe: 8 },
      { id: newId(), day: "Day 2 - Lower", idx: 2, name: "Romanian Deadlift", group: "Hamstrings", sets: 3, reps: "8-10", rest: 120, rpe: 7 },
    ];
    for (const ex of exercises) {
      await execute(
        `INSERT INTO exercises (id, workout_plan_id, day_label, order_index, name, muscle_group, sets, reps, rest_seconds, rpe)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [ex.id, wpId, ex.day, ex.idx, ex.name, ex.group, ex.sets, ex.reps, ex.rest, ex.rpe]
      );
    }

    const assignmentId = newId();
    await execute(
      `INSERT INTO workout_assignments (id, tenant_id, member_id, workout_plan_id, assigned_by, status)
       VALUES (?, ?, ?, ?, ?, 'ACTIVE')`,
      [assignmentId, tenantId, createdMemberIds[0], wpId, trainerUserId]
    );

    await execute(
      `INSERT INTO workout_progress (id, tenant_id, member_id, assignment_id, exercise_id, sets_done, reps_done, weight_kg, body_weight_kg, duration_min, notes)
       VALUES (?, ?, ?, ?, ?, 4, '8,8,7,7', 75, 78.5, 55, 'Felt strong on top sets.')`,
      [newId(), tenantId, createdMemberIds[0], assignmentId, ex1Id]
    );
  }
}

async function main() {
  const roleMap = await seedRolesAndPermissions();

  console.log("Seeding Super Admin...");
  await ensureUser({
    email: SUPER_ADMIN_EMAIL,
    password: SUPER_ADMIN_PASSWORD,
    fullName: "Platform Super Admin",
    tenantId: null,
    roleId: roleMap.get("SUPER_ADMIN")!,
  });

  // Remove the old built-in sample tenants and their tenant-scoped data.
  // The platform super admin has a NULL tenant_id and is preserved.
  await execute("DELETE FROM tenants WHERE slug IN (?, ?)", ["fitzone", "powerhouse"]);

  if (process.env.SEED_DEMO_DATA === "true") {
    await seedTenantDemo(roleMap, {
    name: "FitZone Gym",
    slug: "fitzone",
    subdomain: "fitzone.gymflex.com",
    customDomain: "www.fitzone.com",
    primaryColor: "#2563eb",
    secondaryColor: "#0f172a",
    accentColor: "#38bdf8",
    backgroundColor: "#0b1120",
    surfaceColor: "#111827",
    textColor: "#f8fafc",
    welcomeMessage: "Push your limits at FitZone Gym. Sign in to track your progress.",
    ownerName: "Alex Mercer",
    ownerEmail: "owner@fitzone.com",
    trainerName: "Jordan Lee",
    trainerEmail: "trainer@fitzone.com",
    receptionName: "Sam Rivera",
    receptionEmail: "desk@fitzone.com",
    memberName: "Chris Taylor",
    memberEmail: "member@fitzone.com",
    planPrice: 59,
    saasPlan: "Growth SaaS",
    saasPrice: 149,
    members: [
      { name: "Maya Patel", email: "maya@fitzone.com", phone: "+1 (555) 301-1002" },
      { name: "Liam Chen", email: "liam@fitzone.com", phone: "+1 (555) 301-1003" },
    ],
    });

    await seedTenantDemo(roleMap, {
    name: "PowerHouse Fitness",
    slug: "powerhouse",
    subdomain: "powerhouse.gymflex.com",
    customDomain: "www.powerhousefitness.com",
    primaryColor: "#dc2626",
    secondaryColor: "#18181b",
    accentColor: "#f97316",
    backgroundColor: "#09090b",
    surfaceColor: "#18181b",
    textColor: "#fafafa",
    welcomeMessage: "Welcome to PowerHouse Fitness. Built for strength and intensity.",
    ownerName: "Dana Brooks",
    ownerEmail: "owner@powerhouse.com",
    trainerName: "Marcus Cole",
    trainerEmail: "trainer@powerhouse.com",
    receptionName: "Nina Park",
    receptionEmail: "desk@powerhouse.com",
    memberName: "Devon Hart",
    memberEmail: "member@powerhouse.com",
    planPrice: 79,
    saasPlan: "Pro SaaS",
    saasPrice: 249,
    members: [
      { name: "Sofia Gomez", email: "sofia@powerhouse.com", phone: "+1 (555) 401-2002" },
      { name: "Ethan Wright", email: "ethan@powerhouse.com", phone: "+1 (555) 401-2003" },
    ],
    });
  }

  console.log("Seed completed successfully!");
  console.log(`Super Admin: ${SUPER_ADMIN_EMAIL} / ${SUPER_ADMIN_PASSWORD}`);
}

main()
  .catch((err) => {
    console.error("Seed failed:", err);
    process.exit(1);
  })
  .finally(async () => {
    await pool.end();
  });
