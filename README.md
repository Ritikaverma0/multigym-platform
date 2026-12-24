# MultiGym — Multi-Tenant Gym Management Platform

MultiGym is a multi-tenant gym management platform. Each gym gets an isolated workspace with its own branding, staff, members, plans, payments, attendance, and reports. A platform Super Admin manages gym tenants from one application.

Multiple gym businesses run on one shared application and MySQL database with backend tenant isolation, dynamic branding, custom domains/subdomains, role-based access control (RBAC), and gym operations modules.

---

## Tech Stack

### Frontend (`/`)
- **React 19** + **TypeScript** + **Vite 7**
- **Tailwind CSS 4** (dynamic CSS variable white-label theming)
- **React Router DOM 7**, **TanStack React Query**
- **Axios**, **React Hook Form**, **Zod**
- **Recharts**, **Lucide React**, **Sonner**, **date-fns**

### Backend (`server/`)
- **Node.js** + **Express 5** + **TypeScript (strict)**
- **MySQL 8** via direct **`mysql2/promise`** connection pool (no ORM)
- **JWT** + **bcrypt** authentication with revocable DB sessions
- **Zod** validation, **Helmet**, **CORS**, **express-rate-limit**
- **Multer** image uploads (logo, favicon, login background)
- **Swagger / OpenAPI 3.0** at `/api/docs`
- **Vitest** + **Supertest** for automated testing

---

## Quick Start

### 1. Environment Variables
Copy the example files and fill in your credentials (never commit `.env`):
```bash
cp .env.example .env
cp server/.env.example server/.env
```
In `server/.env`, configure your MySQL credentials and JWT secret:
- `DB_HOST` (e.g. `127.0.0.1`)
- `DB_PORT` (default `3306`)
- `DB_USER` (e.g. `root`)
- `DB_PASSWORD` (your MySQL password)
- `DB_NAME` (your MySQL database name, e.g. `gymflex_db`)
- `DB_CONNECTION_LIMIT=10`
- `JWT_SECRET` (strong random secret, 32+ chars)

### 2. Install Dependencies
```bash
# Frontend
npm install

# Backend
npm --prefix server install
```

### 3. Database Setup & Seed
Creates the database and all tables from `server/database/schema.sql`, then seeds RBAC roles, permissions, and the platform Super Admin:
```bash
npm --prefix server run db:init
npm --prefix server run db:seed
```

### 4. Run in Development
```bash
# Terminal 1 — Backend (http://localhost:5000, Docs: /api/docs)
npm --prefix server run dev

# Terminal 2 — Frontend (http://localhost:5173)
npm run dev
```

### Initial Platform Admin
The default local seed account is `superadmin@gymflex.com` / `ChangeMe123!`. Change the credentials through `SEED_SUPER_ADMIN_EMAIL` and `SEED_SUPER_ADMIN_PASSWORD` in `server/.env` before seeding a non-local environment.

---

## Testing & Verification

```bash
# Automated backend unit, RBAC, HTTP protection, and tenant isolation tests
npm --prefix server test

# Backend TypeScript check & production build
npm --prefix server run typecheck
npm --prefix server run build

# Frontend TypeScript check & production build
npm run build
```

### Cross-Tenant Isolation
Create two gym tenants from the Super Admin platform, then create users and records in each gym. Verify that a user from one gym cannot read or modify the other gym's records. The backend derives tenant scope from the authenticated session and rejects tenant IDs supplied by a client when they do not match that session.

---

## Key API Endpoints
Interactive Swagger documentation is available at `http://localhost:5000/api/docs`.

- **Auth**: `POST /api/auth/login`, `/register-gym`, `/register`, `/logout`, `/forgot-password`, `/reset-password`, `GET /api/auth/me`
- **Platform (Super Admin)**: `GET /api/platform/stats`, `GET/POST /api/platform/tenants`, `PUT /api/platform/tenants/:id`, `PATCH /api/platform/tenants/:id/status`, `POST /api/platform/tenants/:id/subscription`, `GET /api/platform/audit-logs`
- **White-Label Branding & Domains**: `GET /api/tenant/public-branding`, `GET/PUT /api/tenant/branding`, `POST /api/tenant/branding/upload`, `GET/POST /api/tenant/domains`, `DELETE /api/tenant/domains/:id`
- **Staff**: `GET/POST /api/staff`, `PUT /api/staff/:id`
- **Dashboard**: `GET /api/dashboard/stats`
- **Members**: `GET/POST /api/members`, `GET/PUT/DELETE /api/members/:id`
- **Memberships**: `GET/POST/PUT/DELETE /api/membership-plans`, `GET /api/memberships`, `POST /api/memberships/assign`, `POST /api/memberships/:id/renew`
- **Trainers**: `GET/POST/PUT/DELETE /api/trainers`, `POST /api/trainers/:id/assign-member`, `POST /api/trainers/:id/schedules`
- **Attendance**: `GET /api/attendance`, `POST /api/attendance/check-in`, `POST /api/attendance/check-out`
- **Payments & Invoices**: `GET/POST /api/payments`, `PATCH /api/payments/:id/status`, `GET /api/payments/invoices`, `GET /api/payments/gateway-config`
- **Workouts & AI**: `GET/POST/DELETE /api/workouts/plans`, `POST /api/workouts/assignments`, `GET/POST /api/workouts/progress`, `POST /api/profile`, `POST /api/plan/generate`, `GET /api/plan/current`
- **Member Portal**: `GET /api/portal/me`
- **Reports**: `GET /api/reports/overview`, `GET /api/reports/export/payments`

See [docs/DEPLOYMENT_AND_DOMAINS.md](docs/DEPLOYMENT_AND_DOMAINS.md) for custom domain DNS and deployment instructions.
