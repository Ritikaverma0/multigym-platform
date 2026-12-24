import fs from "fs";
import path from "path";
import mysql from "mysql2/promise";
import { env } from "../config/env";

async function initDatabase() {
  const schemaPath = path.resolve(process.cwd(), "database", "schema.sql");
  if (!fs.existsSync(schemaPath)) {
    throw new Error(`Schema file not found at ${schemaPath}`);
  }

  let sql = fs.readFileSync(schemaPath, "utf8");

  // Adapt database name dynamically to match DB_NAME from .env without hardcoding
  const safeDbName = env.db.database.replace(/[^a-zA-Z0-9_]/g, "");
  if (!safeDbName) {
    throw new Error("DB_NAME in .env is invalid or empty.");
  }
  sql = sql.replaceAll("`gymflex_db`", `\`${safeDbName}\``);

  console.log(
    `[db:init] Connecting to MySQL at ${env.db.host}:${env.db.port} as '${env.db.user}'...`
  );

  const conn = await mysql.createConnection({
    host: env.db.host,
    port: env.db.port,
    user: env.db.user,
    password: env.db.password,
    allowPublicKeyRetrieval: env.db.allowPublicKeyRetrieval,
    multipleStatements: true,
  });

  try {
    await conn.query(sql);
    console.log(`[db:init] Database '${safeDbName}' and all tables are ready!`);
  } finally {
    await conn.end();
  }
}

initDatabase().catch((err) => {
  console.error("[db:init] Failed:", err instanceof Error ? err.message : err);
  process.exit(1);
});
