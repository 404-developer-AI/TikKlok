/**
 * Server-side maintenance commands. On the VPS these are run through the
 * `tikklok` command (deploy/tikklok.sh), which loads /etc/tikklok/tikklok.env.
 *
 *   migrate                       Apply database migrations and sync built-in roles
 *   enable-local-login            Turn password sign-in back on (break-glass when Entra fails)
 *   reset-password <email>        Give a local account a new random password
 *   seed-demo [--allow-production] Add fictitious demo users (never real data)
 */
import { eq, sql } from "drizzle-orm";
import { hashPassword } from "./auth/password.js";
import { roleIdByBuiltInKey, syncBuiltInRoles } from "./auth/rbac.js";
import { destroyUserSessions } from "./auth/session.js";
import { config } from "./config.js";
import { db, pool, runMigrations, schema } from "./db/index.js";
import { audit } from "./lib/audit.js";
import { randomToken } from "./lib/crypto.js";
import { getSetting, setSetting } from "./lib/settings.js";

const [command, ...args] = process.argv.slice(2);

async function main(): Promise<void> {
  switch (command) {
    case "migrate": {
      await runMigrations();
      await syncBuiltInRoles();
      console.log("Migrations applied; built-in roles synced.");
      break;
    }
    case "enable-local-login": {
      const auth = await getSetting("auth");
      await setSetting("auth", { ...auth, localLoginEnabled: true }, null);
      await audit(null, "settings.local_login_enabled_by_cli");
      console.log("Password sign-in is on again.");
      break;
    }
    case "reset-password": {
      const email = args[0]?.toLowerCase();
      if (!email) throw new Error("Usage: reset-password <email>");
      const [user] = await db.select().from(schema.users).where(sql`lower(${schema.users.email}) = ${email}`);
      if (!user) throw new Error(`No user with e-mail ${email}`);
      const password = randomToken(15);
      await db
        .update(schema.users)
        .set({ passwordHash: await hashPassword(password), isActive: true, updatedAt: new Date() })
        .where(eq(schema.users.id, user.id));
      await destroyUserSessions(user.id);
      await audit(null, "user.password_reset_by_cli", { type: "user", id: user.id });
      console.log(`New password for ${email}: ${password}`);
      console.log("Sign in and change it. It is not stored anywhere else.");
      break;
    }
    case "seed-demo": {
      if (config.isProd && !args.includes("--allow-production")) {
        throw new Error("Refusing to add demo users in production. Pass --allow-production for a demo server.");
      }
      await runMigrations();
      await syncBuiltInRoles();
      await seedDemo();
      break;
    }
    default:
      console.log("Commands: migrate | enable-local-login | reset-password <email> | seed-demo");
      process.exitCode = command ? 1 : 0;
  }
}

/** Fictitious people only. Domain example.test is reserved and never routable. */
async function seedDemo(): Promise<void> {
  const password = "demo-password-123";
  const people = [
    { email: "admin@example.test", displayName: "Alex Admin", role: "admin" },
    { email: "eva.employer@example.test", displayName: "Eva Employer", role: "employer" },
    { email: "hanna.hr@example.test", displayName: "Hanna HR", role: "hr" },
    { email: "milan.employee@example.test", displayName: "Milan Employee", role: "employee" },
    { email: "sara.employee@example.test", displayName: "Sara Employee", role: "employee" },
  ];
  const passwordHash = await hashPassword(password);
  for (const p of people) {
    const [existing] = await db.select().from(schema.users).where(eq(schema.users.email, p.email));
    if (existing) continue;
    const roleId = await roleIdByBuiltInKey(p.role);
    const [u] = await db
      .insert(schema.users)
      .values({ email: p.email, displayName: p.displayName, passwordHash })
      .returning({ id: schema.users.id });
    if (roleId) await db.insert(schema.userRoles).values({ userId: u!.id, roleId });
    console.log(`  ${p.email}  (${p.role})`);
  }
  const general = await getSetting("general");
  if (!general.publicUrl) await setSetting("general", { publicUrl: "http://localhost:5173", organizationName: "Demo Company" }, null);
  console.log(`Demo users ready. Password for all: ${password}`);
}

try {
  await main();
} catch (err) {
  console.error(err instanceof Error ? err.message : err);
  process.exitCode = 1;
} finally {
  await pool.end();
}
