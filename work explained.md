# MultiGym — Project Explanation

## What the project is

MultiGym is a multi-tenant gym management platform. It lets multiple independent gyms use one application and one database while keeping each gym's users, members, plans, payments, attendance, workouts, and branding separated.

The platform has two kinds of workspaces:

- **Platform workspace:** a Super Admin creates and manages gym tenants.
- **Gym workspace:** each gym's owner and staff manage that gym's day-to-day operations. Members can use the member portal.

The name **MultiGym** describes the main idea: many gyms managed through one platform. “Multi-tenant” describes how the software separates those gyms.

## Why the project is useful

Without a shared platform, each gym might need its own app and deployment. MultiGym centralizes maintenance while giving each gym its own tenant-scoped data, roles, and brand. This lowers duplicated operational work and gives the platform operator one place to manage tenants.

## Main features

- Super Admin tenant and subscription management
- Gym staff, roles, and permissions
- Member records and membership plans
- Optional member portal login created by the gym owner when adding a member
- Personal account settings for profile details, password, and photo
- Light/dark appearance and reduced-motion preferences saved on the user's device
- Attendance and trainer schedules
- Payments and invoices
- Workout plans and progress
- Reports and CSV exports
- Per-gym logo, colors, login message, and domain settings
- Optional AI workout-plan generation

## How it works

1. The Super Admin signs in and creates a gym tenant.
2. The gym owner and staff are registered under that tenant and receive roles and permissions.
3. Users sign in. The API verifies the password, creates a session, and issues a signed token.
4. API requests carry the token. Authentication middleware identifies the user, and tenant middleware determines the user's tenant.
5. Route handlers query records using the authenticated tenant scope. The API does not trust a client-provided tenant ID to grant access to another gym.
6. Branding is loaded for the tenant and applied to the login page and app theme.

When a gym owner adds a member, they can also create that member's portal login by setting a temporary password. The member uses the email and password to sign in; the Member role sends them to their personal portal. Existing members without an account can have portal access enabled from their edit form.

The React and TypeScript frontend uses Vite, Axios, React Query, and React Router. The Express and TypeScript backend uses MySQL through `mysql2/promise`. Passwords are hashed with bcrypt. Roles and permission mappings are stored in the database.

## Why the `tenant_id` field is needed

`tenant_id` tells the backend which gym owns a row. It is used to:

- Filter reads and updates to the signed-in user's gym.
- Keep records from different gyms separate even though they share tables.
- Link operational records such as members, payments, and plans to the right tenant.
- Support tenant-level indexes and foreign-key relationships.

The platform Super Admin is global, so its `users.tenant_id` is `NULL`. Gym users have a tenant ID. Tenant-owned records should be queried with the authenticated tenant ID; a request parameter by itself must never select another tenant.

## What “Dev Brand Preview” means

“Dev Brand Preview” is a selector shown on the login page only while the frontend is running in development. It lets a developer choose an existing gym tenant and preview that tenant's public branding locally, without configuring a real gym subdomain or custom domain.

When selected, the frontend stores the tenant slug locally, loads that tenant's public branding, and sends the development-only `x-tenant-slug` header. The backend only accepts that shortcut outside production. In production, tenant resolution uses the configured host or domain and authenticated tenant context.

### Do we need it?

It is **optional for production** and is hidden from production builds. It is useful during development and demonstrations because it makes it quick to check that different gyms get the right colors, logos, and login experience. If the team always tests on real local subdomains, it can be removed. With no gym tenants in the database, the selector has no options and does not appear.

There is a separate **Live Brand Preview** in gym branding settings. That preview shows unsaved branding edits before the gym owner saves them. It helps avoid committing a logo or color change that looks wrong in the rest of the app.

## Seed data

The seed command creates system roles and permissions and ensures the configured platform Super Admin exists. The built-in FitZone and PowerHouse demo tenants have been removed from the local database and are no longer seeded by default. New gyms can be created by the Super Admin.

## Questions a senior may ask

### What does multi-tenancy mean here?

Multiple gyms use the same application and database. Each gym is a tenant, and backend authorization scopes its data to that tenant.

### How do you prevent one gym from seeing another gym's records?

The backend obtains tenant identity from the authenticated user/session, applies it to database queries, checks role permissions, and rejects attempts to override that scope. Tenant isolation must be enforced on the server, not just hidden in the UI.

### Why use one database instead of one database per gym?

One shared schema simplifies deployment, migrations, and platform reporting. Tenant IDs and backend authorization provide logical separation. A separate database per tenant can provide stronger operational isolation but adds provisioning, migration, and maintenance complexity.

### How is authentication handled?

Passwords are hashed with bcrypt. Login produces a signed token and a revocable server-side session. Protected routes verify the token and permissions before returning data.

### How does white-label branding work?

Branding values are stored per tenant. The frontend loads the active tenant's branding and maps values such as colors and logos into the app theme. A tenant can use a subdomain or custom domain in a deployed setup.

### Why is tenant resolution different in development and production?

Local development often runs on one localhost origin, so a development-only tenant slug makes brand testing convenient. Production uses host/domain resolution and authenticated user context; it must not rely on a client-controlled development header.

### What happens when the Super Admin creates a gym?

The backend creates a tenant record and the associated owner account/role assignment. The gym can then create staff, members, plans, and other tenant-scoped records.

### What are the main security risks to watch?

- Missing tenant filters in a route or database query
- Trusting a tenant ID or role sent by the browser
- Weak or leaked JWT and database secrets
- Incorrect CORS or cookie settings
- Unrestricted file uploads or sensitive data in logs

### How would you test tenant isolation?

Create two tenants with separate users and records. Authenticate as a user from tenant A and verify that listing, reading, updating, and deleting tenant B's records fails. Repeat in the other direction and test attempts to override tenant scope in request parameters and headers.

### What should be improved before a production launch?

Use unique production secrets, a managed database with backups, HTTPS, production CORS/domain settings, rate limits and monitoring, and verified authorization tests for every tenant-scoped route. Configure real tenant domains and remove local-only development shortcuts from production builds.

## Local startup

From the project folder, run the backend and frontend in separate terminals:

```powershell
npm.cmd --prefix server run dev
npm.cmd run dev
```

The frontend is at `http://localhost:5173`; the API and Swagger docs are at `http://localhost:5000` and `http://localhost:5000/api/docs`.
