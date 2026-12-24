
import dotenv from "dotenv";
import path from "path";

dotenv.config({ path: path.resolve(process.cwd(), ".env") });

function parseList(value: string | undefined, fallback: string[]): string[] {
  if (!value) return fallback;

  return value
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

const nodeEnv = process.env.NODE_ENV || "development";
const rawJwtSecret = process.env.JWT_SECRET;

if (nodeEnv === "production" && (!rawJwtSecret || rawJwtSecret.length < 32)) {
  throw new Error(
    "JWT_SECRET must be set to a strong string (at least 32 chars) in production."
  );
}

const dbHost = process.env.DB_HOST || "127.0.0.1";
const dbPort = Number(process.env.DB_PORT || 3306);
const dbUser = process.env.DB_USER || "root";
const dbPassword = process.env.DB_PASSWORD || "";
const dbName = process.env.DB_NAME || "gymflex_db";
const dbConnectionLimit = Number(process.env.DB_CONNECTION_LIMIT || 10);

const dbAllowPublicKeyRetrieval =
  process.env.DB_ALLOW_PUBLIC_KEY_RETRIEVAL !== undefined
    ? process.env.DB_ALLOW_PUBLIC_KEY_RETRIEVAL === "true"
    : nodeEnv !== "production";

const dbSsl = process.env.DB_SSL === "true";

const dbSslCaPath = process.env.DB_SSL_CA
  ? path.resolve(process.cwd(), process.env.DB_SSL_CA)
  : "";

if (dbSsl && !dbSslCaPath) {
  throw new Error("DB_SSL_CA must be provided when DB_SSL=true.");
}

export const env = {
  nodeEnv,
  isDev: nodeEnv !== "production",

  port: Number(process.env.PORT || 5000),

  clientUrl: process.env.CLIENT_URL || "http://localhost:5173",

  corsOrigins: parseList(process.env.CORS_ORIGINS, [
    process.env.CLIENT_URL || "http://localhost:5173",
  ]),

  appBaseDomain: (process.env.APP_BASE_DOMAIN || "gymflex.com").toLowerCase(),

  db: {
    host: dbHost,
    port: dbPort,
    user: dbUser,
    password: dbPassword,
    database: dbName,
    connectionLimit: dbConnectionLimit,
    allowPublicKeyRetrieval: dbAllowPublicKeyRetrieval,
    ssl: dbSsl,
    sslCaPath: dbSslCaPath,
  },

  jwtSecret:
    rawJwtSecret || "dev-only-jwt-secret-change-in-production-32chars-min",

  jwtExpiresIn: process.env.JWT_EXPIRES_IN || "7d",

  uploadDir: path.resolve(process.cwd(), process.env.UPLOAD_DIR || "uploads"),

  maxFileSizeBytes: Number(process.env.MAX_FILE_SIZE_MB || 2) * 1024 * 1024,

  openRouterKey: process.env.OPEN_ROUTER_KEY || "",
  openRouterModel: process.env.OPEN_ROUTER_MODEL || "openai/gpt-4o-mini",

  paymentGatewayProvider: process.env.PAYMENT_GATEWAY_PROVIDER || "manual",
  paymentGatewayKey: process.env.PAYMENT_GATEWAY_KEY || "",
  paymentGatewaySecret: process.env.PAYMENT_GATEWAY_SECRET || "",
};
