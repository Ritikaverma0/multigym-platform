import express from "express";
import cors from "cors";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import { rateLimit } from "express-rate-limit";
import swaggerUi from "swagger-ui-express";
import { env } from "./config/env";
import { testDbConnection } from "./config/db";
import { openApiSpec } from "./config/swagger";
import { resolveTenantByHost } from "./middleware/tenant";
import { errorHandler, notFoundHandler } from "./middleware/errorHandler";
import { authRouter } from "./routes/auth.routes";
import { platformRouter } from "./routes/platform.routes";
import { brandingRouter } from "./routes/branding.routes";
import { staffRouter } from "./routes/staff.routes";
import { dashboardRouter } from "./routes/dashboard.routes";
import { membersRouter } from "./routes/members.routes";
import {
  memberMembershipsRouter,
  membershipPlansRouter,
} from "./routes/memberships.routes";
import { trainersRouter } from "./routes/trainers.routes";
import { attendanceRouter } from "./routes/attendance.routes";
import { paymentsRouter } from "./routes/payments.routes";
import { workoutsRouter } from "./routes/workouts.routes";
import { portalRouter } from "./routes/portal.routes";
import { reportsRouter } from "./routes/reports.routes";
import { planRouter, profileRouter } from "./routes/profile";

export function createApp() {
  const app = express();

  app.set("trust proxy", 1);

  // Security headers (allow uploaded images cross-origin for frontend preview)
  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: "cross-origin" },
    })
  );

  // CORS configuration allowing configured origins and tenant subdomains in dev/prod
  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin) return callback(null, true);
        if (env.corsOrigins.includes(origin)) return callback(null, true);
        try {
          const url = new URL(origin);
          const host = url.hostname.toLowerCase();
          if (env.isDev && (host === "localhost" || host.endsWith(".localhost"))) {
            return callback(null, true);
          }
          if (host.endsWith(`.${env.appBaseDomain}`)) {
            return callback(null, true);
          }
        } catch {
          // Invalid origin URL
        }
        return callback(new Error("Origin not allowed by CORS"));
      },
      credentials: true,
    })
  );

  // Rate limiters
  const apiLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: env.isDev ? 1000 : 300,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      success: false,
      error: { code: "RATE_LIMITED", message: "Too many requests. Try again shortly." },
    },
  });

  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: env.isDev ? 200 : 30,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      success: false,
      error: {
        code: "AUTH_RATE_LIMITED",
        message: "Too many authentication attempts. Please wait before retrying.",
      },
    },
  });

  app.use("/api", apiLimiter);
  app.use("/api/auth/login", authLimiter);
  app.use("/api/auth/register", authLimiter);
  app.use("/api/auth/forgot-password", authLimiter);

  app.use(cookieParser());
  app.use(express.json({ limit: "1mb" }));
  app.use(express.urlencoded({ extended: true }));

  // Serve uploaded branding assets statically
  app.use("/uploads", express.static(env.uploadDir));

  // Resolve tenant from validated hostname (or dev-only x-tenant-slug header)
  app.use(resolveTenantByHost);

  // Health check (includes MySQL connectivity status)
  app.get("/api/health", async (_req, res) => {
    let dbStatus = "connected";
    try {
      await testDbConnection();
    } catch {
      dbStatus = "disconnected";
    }
    res.json({
      success: true,
      service: "gymflex-saas-api",
      status: "ok",
      database: dbStatus,
      timestamp: new Date().toISOString(),
    });
  });

  // Swagger OpenAPI docs
  app.use("/api/docs", swaggerUi.serve, swaggerUi.setup(openApiSpec));
  app.get("/api/docs.json", (_req, res) => res.json(openApiSpec));

  // API Routes
  app.use("/api/auth", authRouter);
  app.use("/api/platform", platformRouter);
  app.use("/api/tenant", brandingRouter);
  app.use("/api/staff", staffRouter);
  app.use("/api/dashboard", dashboardRouter);
  app.use("/api/members", membersRouter);
  app.use("/api/membership-plans", membershipPlansRouter);
  app.use("/api/memberships", memberMembershipsRouter);
  app.use("/api/trainers", trainersRouter);
  app.use("/api/attendance", attendanceRouter);
  app.use("/api/payments", paymentsRouter);
  app.use("/api/workouts", workoutsRouter);
  app.use("/api/portal", portalRouter);
  app.use("/api/reports", reportsRouter);

  // Existing AI training plan endpoints (now secured with auth + tenant isolation)
  app.use("/api/profile", profileRouter);
  app.use("/api/plan", planRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
