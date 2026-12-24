export const openApiSpec = {
  openapi: "3.0.3",
  info: {
    title: "MultiGym API",
    version: "1.0.0",
    description:
      "Multi-tenant, white-label Gym Management SaaS REST API. All tenant routes strictly enforce JWT authentication, RBAC permissions, and server-side tenant isolation.",
  },
  servers: [
    { url: "http://localhost:5000", description: "Local Development Server" },
  ],
  components: {
    securitySchemes: {
      bearerAuth: {
        type: "http",
        scheme: "bearer",
        bearerFormat: "JWT",
      },
    },
  },
  security: [{ bearerAuth: [] }],
  tags: [
    { name: "Health" },
    { name: "Auth" },
    { name: "Platform (Super Admin)" },
    { name: "Tenant & Branding" },
    { name: "Dashboard" },
    { name: "Members" },
    { name: "Memberships" },
    { name: "Trainers" },
    { name: "Attendance" },
    { name: "Payments & Invoices" },
    { name: "Workouts" },
    { name: "Member Portal" },
    { name: "Reports" },
  ],
  paths: {
    "/api/health": {
      get: {
        tags: ["Health"],
        security: [],
        summary: "API health check",
        responses: { "200": { description: "Service healthy" } },
      },
    },
    "/api/auth/login": {
      post: {
        tags: ["Auth"],
        security: [],
        summary: "Sign in with email & password",
        responses: { "200": { description: "Authenticated with JWT token" } },
      },
    },
    "/api/auth/register-gym": {
      post: {
        tags: ["Auth"],
        security: [],
        summary: "Self-service gym workspace registration (creates tenant, branding, owner)",
        responses: { "201": { description: "Tenant created" } },
      },
    },
    "/api/auth/register": {
      post: {
        tags: ["Auth"],
        security: [],
        summary: "Member self-registration within resolved tenant",
        responses: { "201": { description: "Member created" } },
      },
    },
    "/api/auth/me": {
      get: {
        tags: ["Auth"],
        summary: "Fetch current authenticated user, roles, permissions, and tenant branding",
        responses: { "200": { description: "User profile" } },
      },
    },
    "/api/auth/logout": {
      post: {
        tags: ["Auth"],
        summary: "Revoke active session token and clear cookie",
        responses: { "200": { description: "Logged out" } },
      },
    },
    "/api/auth/forgot-password": {
      post: {
        tags: ["Auth"],
        security: [],
        summary: "Request a password reset token",
        responses: { "200": { description: "Reset instructions generated" } },
      },
    },
    "/api/auth/reset-password": {
      post: {
        tags: ["Auth"],
        security: [],
        summary: "Reset password using valid token",
        responses: { "200": { description: "Password reset" } },
      },
    },
    "/api/platform/stats": {
      get: {
        tags: ["Platform (Super Admin)"],
        summary: "Platform-wide KPIs, MRR, and recent activity",
        responses: { "200": { description: "Platform stats" } },
      },
    },
    "/api/platform/tenants": {
      get: {
        tags: ["Platform (Super Admin)"],
        summary: "List all gym tenants with search, status filter, and pagination",
        responses: { "200": { description: "Paginated tenant list" } },
      },
      post: {
        tags: ["Platform (Super Admin)"],
        summary: "Create a new gym tenant with owner account and branding",
        responses: { "201": { description: "Tenant created" } },
      },
    },
    "/api/platform/tenants/{id}": {
      put: {
        tags: ["Platform (Super Admin)"],
        summary: "Update tenant metadata",
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
        responses: { "200": { description: "Tenant updated" } },
      },
    },
    "/api/platform/tenants/{id}/status": {
      patch: {
        tags: ["Platform (Super Admin)"],
        summary: "Activate, suspend, or deactivate a gym tenant",
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
        responses: { "200": { description: "Tenant status updated" } },
      },
    },
    "/api/tenant/public-branding": {
      get: {
        tags: ["Tenant & Branding"],
        security: [],
        summary: "Resolve public branding for login page via hostname or dev slug",
        responses: { "200": { description: "Branding configuration" } },
      },
    },
    "/api/tenant/branding": {
      get: {
        tags: ["Tenant & Branding"],
        summary: "Get authenticated tenant branding & domains",
        responses: { "200": { description: "Tenant branding" } },
      },
      put: {
        tags: ["Tenant & Branding"],
        summary: "Update tenant white-label branding",
        responses: { "200": { description: "Branding saved" } },
      },
    },
    "/api/tenant/branding/upload": {
      post: {
        tags: ["Tenant & Branding"],
        summary: "Upload logo, favicon, or login background image",
        responses: { "200": { description: "Uploaded asset URL" } },
      },
    },
    "/api/dashboard/stats": {
      get: {
        tags: ["Dashboard"],
        summary: "Tenant-scoped dashboard metrics and charts",
        responses: { "200": { description: "Dashboard stats" } },
      },
    },
    "/api/members": {
      get: {
        tags: ["Members"],
        summary: "List members (search, filter, pagination)",
        responses: { "200": { description: "Member list" } },
      },
      post: {
        tags: ["Members"],
        summary: "Create a member",
        responses: { "201": { description: "Member created" } },
      },
    },
    "/api/members/{id}": {
      get: {
        tags: ["Members"],
        summary: "Get member profile with membership, attendance, payment & workout history",
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
        responses: { "200": { description: "Member details" } },
      },
      put: {
        tags: ["Members"],
        summary: "Update member",
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
        responses: { "200": { description: "Member updated" } },
      },
      delete: {
        tags: ["Members"],
        summary: "Deactivate (or hard delete) member",
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
        responses: { "200": { description: "Member removed/deactivated" } },
      },
    },
    "/api/membership-plans": {
      get: { tags: ["Memberships"], summary: "List membership plans", responses: { "200": { description: "Plans" } } },
      post: { tags: ["Memberships"], summary: "Create membership plan", responses: { "201": { description: "Created" } } },
    },
    "/api/memberships/assign": {
      post: { tags: ["Memberships"], summary: "Assign a plan to a member", responses: { "201": { description: "Assigned" } } },
    },
    "/api/trainers": {
      get: { tags: ["Trainers"], summary: "List trainers and schedules", responses: { "200": { description: "Trainers" } } },
      post: { tags: ["Trainers"], summary: "Create trainer", responses: { "201": { description: "Created" } } },
    },
    "/api/attendance": {
      get: { tags: ["Attendance"], summary: "List attendance records", responses: { "200": { description: "Attendance" } } },
    },
    "/api/attendance/check-in": {
      post: { tags: ["Attendance"], summary: "Check in a member (prevents duplicates)", responses: { "201": { description: "Checked in" } } },
    },
    "/api/attendance/check-out": {
      post: { tags: ["Attendance"], summary: "Check out a member", responses: { "200": { description: "Checked out" } } },
    },
    "/api/payments": {
      get: { tags: ["Payments & Invoices"], summary: "List payments", responses: { "200": { description: "Payments" } } },
      post: { tags: ["Payments & Invoices"], summary: "Record payment and generate invoice", responses: { "201": { description: "Recorded" } } },
    },
    "/api/workouts/plans": {
      get: { tags: ["Workouts"], summary: "List workout plans", responses: { "200": { description: "Plans" } } },
      post: { tags: ["Workouts"], summary: "Create workout plan", responses: { "201": { description: "Created" } } },
    },
    "/api/portal/me": {
      get: { tags: ["Member Portal"], summary: "Member self-service dashboard", responses: { "200": { description: "Portal overview" } } },
    },
    "/api/reports/overview": {
      get: { tags: ["Reports"], summary: "Tenant reports & analytics", responses: { "200": { description: "Report data" } } },
    },
    "/api/reports/export/payments": {
      get: { tags: ["Reports"], summary: "Export tenant payments as CSV", responses: { "200": { description: "CSV file" } } },
    },
  },
};
