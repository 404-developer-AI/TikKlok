import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import pg from "pg";
import { config } from "../config.js";
import * as schema from "./schema.js";

export const pool = new pg.Pool({ connectionString: config.databaseUrl, max: 10 });

export const db = drizzle(pool, { schema });

export type Db = typeof db;
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

/** Applies pending SQL migrations from server/drizzle. Forward-only. */
export async function runMigrations(): Promise<void> {
  await migrate(db, { migrationsFolder: config.migrationsDir });
}

export { schema };
