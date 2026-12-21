/**
 * First-run setup: creates the first local admin account. Open only while the
 * users table is empty, and in production only with the setup token that the
 * installer prints (`sudo tikklok setup-token`).
 */
import type { SetupStatusResponse } from "@tikklok/shared";
import { count, sql } from "drizzle-orm";
import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { MIN_PASSWORD_LENGTH, hashPassword } from "../auth/password.js";
import { adminRoleId } from "../auth/rbac.js";
import { createSession } from "../auth/session.js";
import { config } from "../config.js";
import { db, schema } from "../db/index.js";
import { audit } from "../lib/audit.js";
import { safeEqual } from "../lib/crypto.js";
import { HttpError, conflict } from "../lib/errors.js";
import { getSetting, setSetting } from "../lib/settings.js";

export async function needsSetup(): Promise<boolean> {
  const [row] = await db.select({ n: count() }).from(schema.users);
  return (row?.n ?? 0) === 0;
}

const SetupBody = z.object({
  token: z.string().optional(),
  email: z.email().max(200),
  displayName: z.string().trim().min(1).max(100),
  password: z.string().min(MIN_PASSWORD_LENGTH, `Use at least ${MIN_PASSWORD_LENGTH} characters.`).max(200),
  publicUrl: z.url({ protocol: /^https?$/ }).max(200),
  organizationName: z.string().trim().min(1).max(100),
});

export const setupRoutes: FastifyPluginAsync = async (app) => {
  app.get("/api/setup/status", async (): Promise<SetupStatusResponse> => {
    return { needsSetup: await needsSetup(), tokenRequired: Boolean(config.setupToken) };
  });

  app.post(
    "/api/setup",
    { config: { rateLimit: { max: 10, timeWindow: "1 minute" } } },
    async (req, reply) => {
      const body = SetupBody.parse(req.body);
      if (config.setupToken && !safeEqual(body.token ?? "", config.setupToken)) {
        throw new HttpError(403, "bad_setup_token", "The setup token is not correct. Run `sudo tikklok setup-token` on the server.");
      }
      if (config.isProd && !config.setupToken) {
        throw new HttpError(403, "no_setup_token", "No setup token is configured. Run the installer again.");
      }

      const passwordHash = await hashPassword(body.password);
      const adminId = await adminRoleId();

      const userId = await db.transaction(async (tx) => {
        await tx.execute(sql`LOCK TABLE users IN EXCLUSIVE MODE`);
        const [row] = await tx.select({ n: count() }).from(schema.users);
        if ((row?.n ?? 0) > 0) throw conflict("Setup is already done. Sign in instead.", "setup_done");
        const [user] = await tx
          .insert(schema.users)
          .values({ email: body.email.toLowerCase(), displayName: body.displayName, passwordHash })
          .returning({ id: schema.users.id });
        await tx.insert(schema.userRoles).values({ userId: user!.id, roleId: adminId });
        return user!.id;
      });

      const general = await getSetting("general");
      await setSetting(
        "general",
        { ...general, publicUrl: body.publicUrl.replace(/\/+$/, ""), organizationName: body.organizationName },
        userId,
      );
      await audit(req, "setup.completed", { type: "user", id: userId }, { email: body.email }, userId);
      await createSession(req, reply, userId, "local");
      return { ok: true };
    },
  );
};
