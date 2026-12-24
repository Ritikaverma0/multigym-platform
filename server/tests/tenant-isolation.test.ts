import { describe, it, expect } from "vitest";
import request from "supertest";
import type { Request, Response, NextFunction } from "express";
import { createApp } from "../src/app";
import { requireTenant } from "../src/middleware/tenant";
import { requirePermissions, requireRoles } from "../src/middleware/auth";
import {
  hashPassword,
  verifyPassword,
  signAccessToken,
  verifyAccessToken,
} from "../src/utils/crypto";
import { PERMISSIONS } from "../src/config/permissions";

const TENANT_FITZONE = "11111111-1111-4111-8111-111111111111";
const TENANT_POWERHOUSE = "22222222-2222-4222-8222-222222222222";

function mockReqRes(overrides: Partial<Request> = {}) {
  const req = {
    headers: {},
    query: {},
    body: {},
    ...overrides,
  } as Request;
  const res = {} as Response;
  let passedError: unknown = null;
  let nextCalled = false;
  const next: NextFunction = (err?: unknown) => {
    nextCalled = true;
    passedError = err ?? null;
  };
  return { req, res, next, getResult: () => ({ nextCalled, passedError }) };
}

describe("Crypto & Auth Helpers", () => {
  it("hashes and verifies passwords with bcrypt", async () => {
    const hash = await hashPassword("StrongPass123!");
    expect(hash).not.toBe("StrongPass123!");
    expect(await verifyPassword("StrongPass123!", hash)).toBe(true);
    expect(await verifyPassword("WrongPassword", hash)).toBe(false);
  });

  it("signs and verifies JWT access tokens with tenant claims", () => {
    const token = signAccessToken({
      sub: "user-123",
      email: "owner@fitzone.com",
      tenantId: TENANT_FITZONE,
      roles: ["GYM_OWNER"],
      jti: "session-jti-1",
    });
    const decoded = verifyAccessToken(token);
    expect(decoded.sub).toBe("user-123");
    expect(decoded.tenantId).toBe(TENANT_FITZONE);
    expect(decoded.roles).toContain("GYM_OWNER");
  });
});

describe("Tenant Isolation Middleware (Critical Security)", () => {
  it("allows a user to access their own tenant", () => {
    const { req, res, next, getResult } = mockReqRes({
      user: {
        id: "u1",
        email: "owner@fitzone.com",
        fullName: "FitZone Owner",
        tenantId: TENANT_FITZONE,
        roles: ["GYM_OWNER"],
        permissions: [PERMISSIONS.MEMBERS_READ],
        jti: "jti-1",
      },
      headers: { "x-tenant-id": TENANT_FITZONE },
    });

    requireTenant(req, res, next);
    const { nextCalled, passedError } = getResult();
    expect(nextCalled).toBe(true);
    expect(passedError).toBeNull();
    expect(req.tenantId).toBe(TENANT_FITZONE);
  });

  it("BLOCKS cross-tenant access via spoofed x-tenant-id header", () => {
    const { req, res, next, getResult } = mockReqRes({
      user: {
        id: "u1",
        email: "owner@fitzone.com",
        fullName: "FitZone Owner",
        tenantId: TENANT_FITZONE,
        roles: ["GYM_OWNER"],
        permissions: [PERMISSIONS.MEMBERS_READ],
        jti: "jti-1",
      },
      headers: { "x-tenant-id": TENANT_POWERHOUSE },
    });

    requireTenant(req, res, next);
    const { passedError } = getResult();
    expect(passedError).toBeTruthy();
    expect((passedError as { statusCode?: number }).statusCode).toBe(403);
  });

  it("BLOCKS cross-tenant access via spoofed tenantId query param", () => {
    const { req, res, next, getResult } = mockReqRes({
      user: {
        id: "u1",
        email: "owner@fitzone.com",
        fullName: "FitZone Owner",
        tenantId: TENANT_FITZONE,
        roles: ["GYM_OWNER"],
        permissions: [PERMISSIONS.MEMBERS_READ],
        jti: "jti-1",
      },
      query: { tenantId: TENANT_POWERHOUSE },
    });

    requireTenant(req, res, next);
    const { passedError } = getResult();
    expect((passedError as { statusCode?: number }).statusCode).toBe(403);
  });

  it("BLOCKS cross-tenant access via spoofed tenantId request body", () => {
    const { req, res, next, getResult } = mockReqRes({
      user: {
        id: "u1",
        email: "owner@fitzone.com",
        fullName: "FitZone Owner",
        tenantId: TENANT_FITZONE,
        roles: ["GYM_OWNER"],
        permissions: [PERMISSIONS.MEMBERS_WRITE],
        jti: "jti-1",
      },
      body: { tenantId: TENANT_POWERHOUSE },
    });

    requireTenant(req, res, next);
    const { passedError } = getResult();
    expect((passedError as { statusCode?: number }).statusCode).toBe(403);
  });

  it("BLOCKS FitZone user accessing PowerHouse hostname", () => {
    const { req, res, next, getResult } = mockReqRes({
      user: {
        id: "u1",
        email: "owner@fitzone.com",
        fullName: "FitZone Owner",
        tenantId: TENANT_FITZONE,
        roles: ["GYM_OWNER"],
        permissions: [PERMISSIONS.MEMBERS_READ],
        jti: "jti-1",
      },
      resolvedTenant: {
        id: TENANT_POWERHOUSE,
        name: "PowerHouse Fitness",
        slug: "powerhouse",
        status: "ACTIVE",
        source: "host",
      },
    });

    requireTenant(req, res, next);
    const { passedError } = getResult();
    expect((passedError as { statusCode?: number }).statusCode).toBe(403);
  });

  it("allows SUPER_ADMIN to target a specific tenant explicitly", () => {
    const { req, res, next, getResult } = mockReqRes({
      user: {
        id: "sa-1",
        email: "superadmin@gymflex.com",
        fullName: "Super Admin",
        tenantId: null,
        roles: ["SUPER_ADMIN"],
        permissions: Object.values(PERMISSIONS),
        jti: "jti-sa",
      },
      headers: { "x-tenant-id": TENANT_POWERHOUSE },
    });

    requireTenant(req, res, next);
    expect(getResult().passedError).toBeNull();
    expect(req.tenantId).toBe(TENANT_POWERHOUSE);
  });
});

describe("RBAC Middleware", () => {
  it("denies MEMBER from accessing GYM_OWNER role routes", () => {
    const { req, res, next, getResult } = mockReqRes({
      user: {
        id: "m1",
        email: "member@fitzone.com",
        fullName: "Member",
        tenantId: TENANT_FITZONE,
        roles: ["MEMBER"],
        permissions: [PERMISSIONS.PORTAL_READ],
        jti: "jti-m",
      },
    });

    requireRoles("GYM_OWNER", "GYM_ADMIN")(req, res, next);
    expect((getResult().passedError as { statusCode?: number }).statusCode).toBe(403);
  });

  it("denies RECEPTIONIST from BRANDING_WRITE permission", () => {
    const { req, res, next, getResult } = mockReqRes({
      user: {
        id: "r1",
        email: "desk@fitzone.com",
        fullName: "Reception",
        tenantId: TENANT_FITZONE,
        roles: ["RECEPTIONIST"],
        permissions: [PERMISSIONS.ATTENDANCE_WRITE, PERMISSIONS.MEMBERS_READ],
        jti: "jti-r",
      },
    });

    requirePermissions(PERMISSIONS.BRANDING_WRITE)(req, res, next);
    expect((getResult().passedError as { statusCode?: number }).statusCode).toBe(403);
  });
});

describe("HTTP API Endpoints & Protection", () => {
  const app = createApp();

  it("GET /api/health returns 200 ok", async () => {
    const res = await request(app).get("/api/health");
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.service).toBe("gymflex-saas-api");
  });

  it("GET /api/docs.json serves valid OpenAPI 3.0 spec", async () => {
    const res = await request(app).get("/api/docs.json");
    expect(res.status).toBe(200);
    expect(res.body.openapi).toBe("3.0.3");
    expect(res.body.paths["/api/auth/login"]).toBeDefined();
    expect(res.body.paths["/api/members"]).toBeDefined();
  });

  it("rejects unauthenticated requests to all protected routes with 401", async () => {
    const protectedEndpoints = [
      "/api/auth/me",
      "/api/platform/tenants",
      "/api/platform/stats",
      "/api/tenant/branding",
      "/api/dashboard/stats",
      "/api/members",
      "/api/membership-plans",
      "/api/trainers",
      "/api/attendance",
      "/api/payments",
      "/api/workouts/plans",
      "/api/reports/overview",
      "/api/portal/me",
    ];

    for (const endpoint of protectedEndpoints) {
      const res = await request(app).get(endpoint);
      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
    }
  });

  it("validates malformed login payload with 400", async () => {
    const res = await request(app)
      .post("/api/auth/login")
      .send({ email: "not-an-email", password: "" });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("returns 404 JSON envelope for unknown API routes", async () => {
    const res = await request(app).get("/api/non-existent-route");
    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
  });
});
