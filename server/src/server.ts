import { createApp } from "./app";
import { env } from "./config/env";
import { testDbConnection } from "./config/db";

const app = createApp();

app.listen(env.port, async () => {
  console.log(
    `[GymFlex API] Running on http://localhost:${env.port} (${env.nodeEnv})`
  );
  console.log(
    `[GymFlex API] Swagger Docs: http://localhost:${env.port}/api/docs`
  );
  try {
    await testDbConnection();
    console.log(
      `[GymFlex DB] Connected to MySQL (${env.db.host}:${env.db.port}/${env.db.database})`
    );
  } catch (err) {
    console.warn(
      `[GymFlex DB] Could not connect to MySQL (${env.db.host}:${env.db.port}/${env.db.database}):`,
      err instanceof Error ? err.message : err
    );
  }
});
