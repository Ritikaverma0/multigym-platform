# Custom Domains, Subdomains & Deployment Guide

## 1. Multi-Tenant Domain Resolution

GymFlex resolves the active tenant **server-side** via `resolveTenantByHost` (`server/src/middleware/tenant.ts`):
1. Exact hostname match against `tenant_domains.domain` (supports custom domains like `www.fitzone.com`).
2. Subdomain extraction against `APP_BASE_DOMAIN` (e.g., `fitzone.gymflex.com` -> slug `fitzone`).
3. Development only (`NODE_ENV !== "production"`): safe `x-tenant-slug` header used by the local preview selector on the Login page.

---

## 2. DNS Configuration

### A. Platform Wildcard Subdomains
Create one wildcard DNS record pointing to your frontend/proxy host:
- **Type**: `CNAME` (or `A` pointing to load balancer IP)
- **Name**: `*`
- **Value**: `your-app-host.example.com`

### B. Custom Gym Domains (e.g., `www.fitzone.com`)
When a gym owner adds a custom domain in **Business & Domains**, instruct them to add:
1. **Routing record**:
   - **Type**: `CNAME`
   - **Name**: `www` (or `@` ALIAS/ANAME for apex domains)
   - **Value**: `cname.gymflex.com`
2. **Ownership verification record**:
   - **Type**: `TXT`
   - **Name**: `_gymflex-verify` (or root)
   - **Value**: the `verification_token` displayed inside the Business Settings page

Enable automated TLS/SSL certificates via Cloudflare for SaaS, Caddy, Vercel Domains, or Render Custom Domains.

---

## 3. Reverse Proxy & Headers
When running behind Nginx/Cloudflare/Vercel/Render:
- Forward the original host header (`X-Forwarded-Host` or `Host`).
- Express is configured with `app.set("trust proxy", 1)`.

---

## 4. Production Deployment Checklist

1. **Database (MySQL 8)**:
   - Provision a MySQL 8+ database.
   - Set `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`, and `DB_CONNECTION_LIMIT` in your backend environment.
   - Initialize tables using `server/database/schema.sql` (or `npm --prefix server run db:init`).
   - Run `npm --prefix server run db:seed` once to seed roles, permissions, and the Super Admin account (update `SEED_SUPER_ADMIN_EMAIL` / `SEED_SUPER_ADMIN_PASSWORD` first).
2. **Backend (`server/`)**:
   - Build: `npm run build`
   - Start: `npm start`
   - Required env vars: `NODE_ENV=production`, `PORT`, `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`, `JWT_SECRET` (min 32 random chars), `CLIENT_URL`, `CORS_ORIGINS`, `APP_BASE_DOMAIN`.
   - Optional: `OPEN_ROUTER_KEY` / `OPEN_ROUTER_MODEL` for AI workout generation, `PAYMENT_GATEWAY_*` for live payment gateway integration.
3. **Frontend (root)**:
   - Set `VITE_API_URL=https://api.gymflex.com`
   - Build: `npm run build`
   - Serve `dist/` with SPA fallback (`index.html`).
