import type { MeResponse, ProvidersResponse } from "@tikklok/shared";
import { and, eq, isNull, sql } from "drizzle-orm";
import type { FastifyPluginAsync, FastifyReply } from "fastify";
import { z } from "zod";
import { beginLogin, completeLogin, loadEntra, type EntraFlowState } from "../auth/entra.js";
import { verifyPassword } from "../auth/password.js";
import { getAccess, requireAuth } from "../auth/rbac.js";
import { createSession, destroySession } from "../auth/session.js";
import { config } from "../config.js";
import { db, schema } from "../db/index.js";
import { audit } from "../lib/audit.js";
import { decrypt, encrypt } from "../lib/crypto.js";
import { HttpError, unauthorized } from "../lib/errors.js";
import { getSetting } from "../lib/settings.js";
import { needsSetup } from "./setup.js";

const FLOW_COOKIE = "tikklok_oidc";
const FLOW_PATH = "/api/auth/entra";

const LoginBody = z.object({
  email: z.string().trim().min(1).max(200),
  password: z.string().min(1).max(200),
});

function loginError(reply: FastifyReply, code: string) {
  return reply.redirect(`/login?error=${encodeURIComponent(code)}`);
}

export const authRoutes: FastifyPluginAsync = async (app) => {
  app.get("/api/auth/providers", async (): Promise<ProvidersResponse> => {
    const [auth, general, setup] = await Promise.all([getSetting("auth"), getSetting("general"), needsSetup()]);
    const e = auth.entra;
    return {
      needsSetup: setup,
      local: auth.localLoginEnabled,
      entra: e.enabled && Boolean(e.tenantId && e.clientId && e.clientSecretEnc && general.publicUrl),
      organizationName: general.organizationName,
    };
  });

  app.post(
    "/api/auth/login",
    { config: { rateLimit: { max: 10, timeWindow: "1 minute" } } },
    async (req, reply) => {
      const body = LoginBody.parse(req.body);
      const auth = await getSetting("auth");
      if (!auth.localLoginEnabled) {
        throw new HttpError(403, "local_disabled", "Sign-in with a password is turned off. Use Sign in with Microsoft.");
      }
      const [user] = await db
        .select()
        .from(schema.users)
        .where(sql`lower(${schema.users.email}) = ${body.email.toLowerCase()}`);
      const ok = await verifyPassword(user?.passwordHash, body.password);
      if (!user || !ok) {
        await audit(req, "auth.login_failed", null, { email: body.email.toLowerCase(), method: "local" }, null);
        throw unauthorized("The e-mail address or password is not correct.");
      }
      if (!user.isActive) throw new HttpError(403, "inactive", "This account is turned off. Contact your administrator.");
      await createSession(req, reply, user.id, "local");
      await audit(req, "auth.login", { type: "user", id: user.id }, { method: "local" }, user.id);
      return { ok: true };
    },
  );

  app.post("/api/auth/logout", async (req, reply) => {
    if (req.user) await audit(req, "auth.logout", { type: "user", id: req.user.id });
    await destroySession(req, reply);
    return { ok: true };
  });

  app.get("/api/auth/me", { preHandler: requireAuth }, async (req): Promise<MeResponse> => {
    const user = req.user!;
    const [access, general] = await Promise.all([getAccess(user.id), getSetting("general")]);
    return {
      user: { id: user.id, email: user.email, displayName: user.displayName, authMethod: user.authMethod },
      permissions: [...access.permissions].sort(),
      isAdmin: access.isAdmin,
      organizationName: general.organizationName,
    };
  });

  // --- Microsoft Entra ID -------------------------------------------------

  app.get("/api/auth/entra/start", async (req, reply) => {
    const ctx = await loadEntra();
    if (!ctx) return loginError(reply, "entra_off");
    const { url, flow } = await beginLogin(ctx);
    reply.setCookie(FLOW_COOKIE, encrypt(JSON.stringify(flow)), {
      path: FLOW_PATH,
      httpOnly: true,
      secure: config.cookieSecure,
      sameSite: "lax",
      maxAge: 600,
    });
    return reply.redirect(url.href);
  });

  app.get("/api/auth/entra/callback", async (req, reply) => {
    const raw = req.cookies[FLOW_COOKIE];
    reply.clearCookie(FLOW_COOKIE, { path: FLOW_PATH });
    const query = req.query as Record<string, string | undefined>;
    if (query.error) return loginError(reply, "entra_denied");
    if (!raw) return loginError(reply, "entra_expired");

    const ctx = await loadEntra();
    if (!ctx) return loginError(reply, "entra_off");

    let identity;
    try {
      const flow = JSON.parse(decrypt(raw)) as EntraFlowState;
      // Behind the Sophos proxy the request URL is plain HTTP; rebuild it on the public URL.
      const callbackUrl = new URL(req.url, ctx.redirectUri);
      identity = await completeLogin(ctx, callbackUrl, flow);
    } catch (err) {
      req.log.warn({ err }, "Entra sign-in failed");
      return loginError(reply, "entra_failed");
    }

    const s = ctx.settings;
    if (identity.tenantId.toLowerCase() !== s.tenantId.toLowerCase()) return loginError(reply, "wrong_tenant");
    const domain = identity.email.split("@")[1] ?? "";
    if (s.allowedDomains.length && !s.allowedDomains.map((d) => d.toLowerCase()).includes(domain)) {
      return loginError(reply, "domain_not_allowed");
    }

    // 1. Known Entra account  2. Pre-created user with the same e-mail  3. Auto-provision
    let [user] = await db
      .select()
      .from(schema.users)
      .where(and(eq(schema.users.entraTenantId, identity.tenantId), eq(schema.users.entraObjectId, identity.objectId)));

    if (!user) {
      const [byEmail] = await db
        .select()
        .from(schema.users)
        .where(and(sql`lower(${schema.users.email}) = ${identity.email}`, isNull(schema.users.entraObjectId)));
      if (byEmail) {
        [user] = await db
          .update(schema.users)
          .set({ entraTenantId: identity.tenantId, entraObjectId: identity.objectId, updatedAt: new Date() })
          .where(eq(schema.users.id, byEmail.id))
          .returning();
        await audit(req, "user.linked_entra", { type: "user", id: byEmail.id }, { email: identity.email }, byEmail.id);
      }
    }

    if (!user && s.autoProvision) {
      user = await db.transaction(async (tx) => {
        const [created] = await tx
          .insert(schema.users)
          .values({
            email: identity.email,
            displayName: identity.displayName || identity.email,
            entraTenantId: identity.tenantId,
            entraObjectId: identity.objectId,
          })
          .returning();
        if (s.defaultRoleId) await tx.insert(schema.userRoles).values({ userId: created!.id, roleId: s.defaultRoleId });
        return created;
      });
      await audit(req, "user.provisioned", { type: "user", id: user!.id }, { email: identity.email }, user!.id);
    }

    if (!user) return loginError(reply, "not_registered");
    if (!user.isActive) return loginError(reply, "inactive");

    if (identity.displayName && identity.displayName !== user.displayName) {
      await db
        .update(schema.users)
        .set({ displayName: identity.displayName, updatedAt: new Date() })
        .where(eq(schema.users.id, user.id));
    }

    await createSession(req, reply, user.id, "entra");
    await audit(req, "auth.login", { type: "user", id: user.id }, { method: "entra" }, user.id);
    return reply.redirect("/");
  });
};
