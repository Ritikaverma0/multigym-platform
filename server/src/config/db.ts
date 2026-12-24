
import crypto from "crypto";
import fs from "fs";
import path from "path";

import mysql, {
  type Pool,
  type PoolConnection,
  type ResultSetHeader,
  type RowDataPacket,
} from "mysql2/promise";

import { env } from "./env";

export type QueryValue =
  | string
  | number
  | boolean
  | Date
  | Buffer
  | null
  | undefined;

export type QueryParams = QueryValue[];
export type DbExecutor = Pool | PoolConnection;

// Load TiDB SSL certificate when SSL is enabled
const sslConfig = env.db.ssl
  ? {
    ca: fs.readFileSync(env.db.sslCaPath, "utf8"),
    minVersion: "TLSv1.2" as const,
  }
  : undefined;

// Create MySQL connection pool
export const pool: Pool = mysql.createPool({
  host: env.db.host,
  port: env.db.port,
  user: env.db.user,
  password: env.db.password,
  database: env.db.database,

  waitForConnections: true,
  connectionLimit: env.db.connectionLimit,
  allowPublicKeyRetrieval: env.db.allowPublicKeyRetrieval,
  queueLimit: 0,

  decimalNumbers: false,
  timezone: "Z",
  dateStrings: false,

  ...(sslConfig ? { ssl: sslConfig } : {}),
});

export function newId(): string {
  return crypto.randomUUID();
}

export function parseJson<T>(value: unknown, fallback: T): T {
  if (value === null || value === undefined) return fallback;

  if (typeof value === "object") return value as T;

  if (typeof value === "string") {
    try {
      return JSON.parse(value) as T;
    } catch {
      return fallback;
    }
  }

  return fallback;
}

export function toSqlDate(value: Date | string): string {
  if (typeof value === "string") {
    const trimmed = value.trim();

    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;

    const parsed = new Date(trimmed);

    if (!Number.isNaN(parsed.getTime())) {
      return parsed.toISOString().slice(0, 10);
    }

    return trimmed.slice(0, 10);
  }

  return value.toISOString().slice(0, 10);
}

export function toBool(value: unknown): boolean {
  return value === true || value === 1 || value === "1";
}

function normalizeParams(
  params: QueryParams = []
): Array<string | number | boolean | Date | Buffer | null> {
  return params.map((p) => (p === undefined ? null : p));
}

export async function query<T = RowDataPacket>(
  sql: string,
  params: QueryParams = [],
  executor: DbExecutor = pool
): Promise<T[]> {
  const [rows] = await executor.query<RowDataPacket[]>(
    sql,
    normalizeParams(params)
  );

  return rows as T[];
}

export async function queryOne<T = RowDataPacket>(
  sql: string,
  params: QueryParams = [],
  executor: DbExecutor = pool
): Promise<T | null> {
  const rows = await query<T>(sql, params, executor);

  return rows.length > 0 ? rows[0] : null;
}

export async function execute(
  sql: string,
  params: QueryParams = [],
  executor: DbExecutor = pool
): Promise<ResultSetHeader> {
  const [result] = await executor.execute<ResultSetHeader>(
    sql,
    normalizeParams(params)
  );

  return result;
}

export async function withTransaction<T>(
  fn: (conn: PoolConnection) => Promise<T>
): Promise<T> {
  const conn = await pool.getConnection();

  try {
    await conn.beginTransaction();

    const result = await fn(conn);

    await conn.commit();

    return result;
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

export async function testDbConnection(): Promise<boolean> {
  const conn = await pool.getConnection();

  try {
    await conn.ping();
    return true;
  } finally {
    conn.release();
  }
}