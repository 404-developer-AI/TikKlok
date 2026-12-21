/**
 * Administration: settings (incl. Entra ID), users, roles and the audit log.
 * Every route checks permissions on the server; the rules from
 * docs/ROLES-PERMISSIONS.md (no escalation, admin-only for admins, last admin)
 * are enforced here.
 */
import {
  PERMISSIONS,
  isPermissionKey,
  missingRequirements,
  type AuditEntryDto,
  type AuthSettingsResponse,
  type RoleDto,
  type UserDto,
} from "@tikklok/shared";
import { and, count, desc, eq, inArray, lt, sql } from "drizzle-orm";
import type { FastifyPluginAsync, FastifyRequest } from "fastify";
import { z } from "zod";
import { clearEntraCache, isGuid, testCredentials } from "../auth/entra.js";
import {
  activeAdminUserIds,
  assertPermission,
  clearAccessCache,
  getAccess,
  requirePermission,
  type Access,
} from "../auth/rbac.js";
import { destroyUserSessions } from "../auth/session.js";
import { db, schema, type Tx } from "../db/index.js";
import { audit } from "../lib/audit.js";
import { decrypt, encrypt } from "../lib/crypto.js";
import { badRequest, conflict, forbidden, notFound } from "../lib/errors.js";
import { getSetting, redirectUriFor, setSetting } from "../lib/settings.js";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

async function rolePermissionMap(roleIds: string[]): Promise<Map<string, { builtInKey: string | null; permissions: Set<string> }>> {
  const map = new Map<string, { builtInKey: string | null; permissions: Set<string> }>();
  if (!roleIds.length) return map;
  const rows = await db.select().from(schema.roles).where(inArray(schema.roles.id, roleIds));
  for (const r of rows) map.set(r.id, { builtInKey: r.builtInKey, permissions: new Set() });
  const perms = await db.select().from(schema.rolePermissions).where(inArray(schema.rolePermissions.roleId, roleIds));
  for (const p of perms) map.get(p.roleId)?.permissions.add(p.permission);
  return map;
}

/** No escalation: an actor gives only roles whose permissions they hold; only admins give Admin. */
async function assertCanGiveRoles(actor: Access, roleIds: string[]): Promise<void> {
  const map = await rolePermissionMap(roleIds);
  if (map.size !== new Set(roleIds).size) throw badRequest("One of the roles does not exist.");
  for (const role of map.values()) {
    if (role.builtInKey === "admin" && !actor.isAdmin) throw forbidden("Only an admin gives the Admin role.");
    for (const p of role.permissions) {
      if (!actor.permissions.has(p)) throw forbidden("You cannot give a role with permissions you do not hold yourself.");
    }
  }
}

async function assertAdminRemains(tx: Tx): Promise<void> {
  const ids = await activeAdminUserIds(tx);
  if (ids.length === 0) throw conflict("This would leave no active admin. Give another user the Admin role first.", "last_admin");
}

function actorOf(req: FastifyRequest) {
  return req.user!;
}

// ---------------------------------------------------------------------------
// Schemas
// ---------------------------------------------------------------------------

const SettingsBody = z.object({
  publicUrl: z.url({ protocol: /^https?$/ }).max(200),
  organizationName: z.string().trim().min(1).max(100),
  localLoginEnabled: z.boolean(),
  entra: z.object({
    enabled: z.boolean(),
    tenantId: z.string().trim().max(64),
    clientId: z.string().trim().max(64),
    /** Empty or absent keeps the stored secret. */
    clientSecret: z.string().max(500).optional(),
    autoProvision: z.boolean(),
    defaultRoleId: z.uuid().nullable(),
    allowedDomains: z.array(z.string().trim().toLowerCase().min(1).max(100)).max(20),
  }),
});

const TestEntraBody = z.object({
  tenantId: z.string().trim(),
  clientId: z.string().trim(),
  clientSecret: z.string().optional(),
});

const UserCreateBody = z.object({
  email: z.email().max(200),
  displayName: z.string().trim().min(1).max(100),
  roleIds: z.array(z.uuid()).max(50),
});

const UserPatchBody = z.object({
  displayName: z.string().trim().min(1).max(100).optional(),
  isActive: z.boolean().optional(),
  roleIds: z.array(z.uuid()).max(50).optional(),
});

const RoleBody = z.object({
  name: z.string().trim().min(1).max(60),
  description: z.string().trim().max(300).default(""),
  permissions: z.array(z.string()).max(500),
});

const IdParams = z.object({ id: z.uuid() });

// ---------------------------------------------------------------------------
// Routes
// ---------------------------------------------------------------------------

export const adminRoutes: FastifyPluginAsync = async (app) => {
  // --- Settings -----------------------------------------------------------

  app.get("/api/admin/settings", { preHandler: requirePermission("settings.manage") }, async (): Promise<AuthSettingsResponse> => {
    const [general, auth] = await Promise.all([getSetting("general"), getSetting("auth")]);
    const { clientSecretEnc, ...entra } = auth.entra;
    return {
      publicUrl: general.publicUrl,
      organizationName: general.organizationName,
      localLoginEnabled: auth.localLoginEnabled,
      entra: { ...entra, clientSecretSet: Boolean(clientSecretEnc) },
      redirectUri: redirectUriFor(general.publicUrl),
    };
  });

  app.put("/api/admin/settings", { preHandler: requirePermission("settings.manage") }, async (req) => {
    const actor = actorOf(req);
    await assertPermission(actor.id, "settings.manage");
    const body = SettingsBody.parse(req.body);
    const [general, auth] = await Promise.all([getSetting("general"), getSetting("auth")]);

    const newSecret = body.entra.clientSecret?.trim();
    const clientSecretEnc = newSecret ? encrypt(newSecret) : auth.entra.clientSecretEnc;
    const e = body.entra;

    if (e.enabled) {
      if (!isGuid(e.tenantId)) throw badRequest("Tenant ID must be the directory (tenant) GUID from Entra ID.");
      if (!isGuid(e.clientId)) throw badRequest("Client ID must be the application (client) GUID from Entra ID.");
      if (!clientSecretEnc) throw badRequest("Enter the client secret.");
    }
    if (!body.localLoginEnabled && !e.enabled) {
      throw badRequest("Turn on Microsoft sign-in before you turn off password sign-in.");
    }
    if (e.defaultRoleId) {
      const access = await getAccess(actor.id);
      const map = await rolePermissionMap([e.defaultRoleId]);
      const role = map.get(e.defaultRoleId);
      if (!role) throw badRequest("The default role does not exist.");
      if (role.builtInKey === "admin") throw badRequest("New users cannot get the Admin role automatically.");
      for (const p of role.permissions) {
        if (!access.permissions.has(p)) throw forbidden("You cannot pick a default role with permissions you do not hold.");
      }
    }

    const nextGeneral = { publicUrl: body.publicUrl.replace(/\/+$/, ""), organizationName: body.organizationName };
    const nextAuth = {
      localLoginEnabled: body.localLoginEnabled,
      entra: {
        enabled: e.enabled,
        tenantId: e.tenantId,
        clientId: e.clientId,
        clientSecretEnc,
        autoProvision: e.autoProvision,
        defaultRoleId: e.defaultRoleId,
        allowedDomains: [...new Set(e.allowedDomains)],
      },
    };
    await setSetting("general", nextGeneral, actor.id);
    await setSetting("auth", nextAuth, actor.id);
    clearEntraCache();

    const redact = (a: typeof auth) => ({ ...a, entra: { ...a.entra, clientSecretEnc: undefined } });
    await audit(req, "settings.changed", { type: "settings", id: "general+auth" }, {
      before: { general, auth: redact(auth) },
      after: { general: nextGeneral, auth: redact(nextAuth) },
      secretChanged: Boolean(newSecret),
    });
    return { ok: true };
  });

  app.post("/api/admin/settings/test-entra", { preHandler: requirePermission("settings.manage") }, async (req) => {
    const body = TestEntraBody.parse(req.body);
    if (!isGuid(body.tenantId) || !isGuid(body.clientId)) {
      return { ok: false, message: "Tenant ID and client ID must both be GUIDs." };
    }
    const auth = await getSetting("auth");
    const secret = body.clientSecret?.trim() || (auth.entra.clientSecretEnc ? decrypt(auth.entra.clientSecretEnc) : "");
    if (!secret) return { ok: false, message: "Enter the client secret." };
    try {
      await testCredentials(body.tenantId, body.clientId, secret);
      return { ok: true, message: "Microsoft accepted the tenant, client ID and secret." };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return { ok: false, message: `Microsoft refused the request: ${message}` };
    }
  });

  // --- Users --------------------------------------------------------------

  app.get("/api/admin/users", { preHandler: requirePermission("users.view") }, async (): Promise<UserDto[]> => {
    const users = await db.select().from(schema.users).orderBy(schema.users.displayName);
    const links = await db.select().from(schema.userRoles);
    const byUser = new Map<string, string[]>();
    for (const l of links) byUser.set(l.userId, [...(byUser.get(l.userId) ?? []), l.roleId]);
    return users.map((u) => ({
      id: u.id,
      email: u.email,
      displayName: u.displayName,
      isActive: u.isActive,
      hasPassword: Boolean(u.passwordHash),
      linkedToEntra: Boolean(u.entraObjectId),
      lastLoginAt: u.lastLoginAt?.toISOString() ?? null,
      roleIds: byUser.get(u.id) ?? [],
    }));
  });

  app.post("/api/admin/users", { preHandler: requirePermission("users.manage") }, async (req) => {
    const actor = actorOf(req);
    await assertPermission(actor.id, "users.manage");
    const body = UserCreateBody.parse(req.body);
    await assertCanGiveRoles(await getAccess(actor.id), body.roleIds);
    const email = body.email.toLowerCase();
    const [exists] = await db.select({ id: schema.users.id }).from(schema.users).where(sql`lower(${schema.users.email}) = ${email}`);
    if (exists) throw conflict("A user with this e-mail address already exists.");
    const id = await db.transaction(async (tx) => {
      const [u] = await tx.insert(schema.users).values({ email, displayName: body.displayName }).returning({ id: schema.users.id });
      if (body.roleIds.length) await tx.insert(schema.userRoles).values(body.roleIds.map((roleId) => ({ userId: u!.id, roleId })));
      return u!.id;
    });
    await audit(req, "user.created", { type: "user", id }, { email, displayName: body.displayName, roleIds: body.roleIds });
    return { id };
  });

  app.patch("/api/admin/users/:id", { preHandler: requirePermission("users.manage") }, async (req) => {
    const actor = actorOf(req);
    await assertPermission(actor.id, "users.manage");
    const { id } = IdParams.parse(req.params);
    const body = UserPatchBody.parse(req.body);
    const [target] = await db.select().from(schema.users).where(eq(schema.users.id, id));
    if (!target) throw notFound("User not found.");

    const actorAccess = await getAccess(actor.id);
    const targetAccess = await getAccess(id);
    if (targetAccess.isAdmin && !actorAccess.isAdmin) throw forbidden("Only an admin changes an admin.");
    if (body.isActive === false && id === actor.id) throw badRequest("You cannot turn off your own account.");

    const before = await db.select({ roleId: schema.userRoles.roleId }).from(schema.userRoles).where(eq(schema.userRoles.userId, id));
    const oldRoleIds = before.map((r) => r.roleId);
    let added: string[] = [];
    let removed: string[] = [];
    if (body.roleIds) {
      const next = new Set(body.roleIds);
      added = [...next].filter((r) => !oldRoleIds.includes(r));
      removed = oldRoleIds.filter((r) => !next.has(r));
      await assertCanGiveRoles(actorAccess, added);
      const removedMap = await rolePermissionMap(removed);
      if ([...removedMap.values()].some((r) => r.builtInKey === "admin") && !actorAccess.isAdmin) {
        throw forbidden("Only an admin removes the Admin role.");
      }
    }

    await db.transaction(async (tx) => {
      const patch: Partial<typeof schema.users.$inferInsert> = { updatedAt: new Date() };
      if (body.displayName !== undefined) patch.displayName = body.displayName;
      if (body.isActive !== undefined) patch.isActive = body.isActive;
      await tx.update(schema.users).set(patch).where(eq(schema.users.id, id));
      if (removed.length) {
        await tx.delete(schema.userRoles).where(and(eq(schema.userRoles.userId, id), inArray(schema.userRoles.roleId, removed)));
      }
      if (added.length) await tx.insert(schema.userRoles).values(added.map((roleId) => ({ userId: id, roleId })));
      await assertAdminRemains(tx);
    });

    clearAccessCache(id);
    if (body.isActive === false) await destroyUserSessions(id);
    await audit(req, "user.changed", { type: "user", id }, {
      before: { displayName: target.displayName, isActive: target.isActive, roleIds: oldRoleIds },
      after: { displayName: body.displayName, isActive: body.isActive, rolesAdded: added, rolesRemoved: removed },
    });
    return { ok: true };
  });

  // --- Roles --------------------------------------------------------------

  app.get("/api/admin/permissions", { preHandler: requirePermission("roles.manage") }, async () => PERMISSIONS);

  app.get(
    "/api/admin/roles",
    {
      preHandler: async (req) => {
        if (!req.user) throw forbidden();
        const a = await getAccess(req.user.id);
        if (!a.permissions.has("roles.manage") && !a.permissions.has("users.view")) throw forbidden();
      },
    },
    async (): Promise<RoleDto[]> => {
      const roles = await db.select().from(schema.roles).orderBy(sql`${schema.roles.builtInKey} IS NULL`, schema.roles.name);
      const perms = await db.select().from(schema.rolePermissions);
      const counts = await db
        .select({ roleId: schema.userRoles.roleId, n: count() })
        .from(schema.userRoles)
        .groupBy(schema.userRoles.roleId);
      const countMap = new Map(counts.map((c) => [c.roleId, c.n]));
      return roles.map((r) => ({
        id: r.id,
        name: r.name,
        description: r.description,
        builtInKey: r.builtInKey,
        permissions: perms.filter((p) => p.roleId === r.id && isPermissionKey(p.permission)).map((p) => p.permission),
        userCount: countMap.get(r.id) ?? 0,
      }));
    },
  );

  async function validateRolePermissions(actorId: string, permissions: string[], previous: string[] = []) {
    const unknown = permissions.filter((p) => !isPermissionKey(p));
    if (unknown.length) throw badRequest(`Unknown permissions: ${unknown.join(", ")}`);
    const broken = missingRequirements(permissions);
    if (broken.length) throw badRequest(`These permissions need another permission turned on as well: ${broken.join(", ")}`);
    const access = await getAccess(actorId);
    for (const p of new Set([...permissions, ...previous])) {
      if (!access.permissions.has(p)) throw forbidden("You cannot create or change a role with permissions you do not hold.");
    }
  }

  app.post("/api/admin/roles", { preHandler: requirePermission("roles.manage") }, async (req) => {
    const actor = actorOf(req);
    await assertPermission(actor.id, "roles.manage");
    const body = RoleBody.parse(req.body);
    const permissions = [...new Set(body.permissions)];
    await validateRolePermissions(actor.id, permissions);
    const [nameTaken] = await db.select({ id: schema.roles.id }).from(schema.roles).where(eq(schema.roles.name, body.name));
    if (nameTaken) throw conflict("A role with this name already exists.");
    const id = await db.transaction(async (tx) => {
      const [role] = await tx.insert(schema.roles).values({ name: body.name, description: body.description }).returning({ id: schema.roles.id });
      if (permissions.length) await tx.insert(schema.rolePermissions).values(permissions.map((permission) => ({ roleId: role!.id, permission })));
      return role!.id;
    });
    await audit(req, "role.created", { type: "role", id }, { name: body.name, permissions });
    return { id };
  });

  app.put("/api/admin/roles/:id", { preHandler: requirePermission("roles.manage") }, async (req) => {
    const actor = actorOf(req);
    await assertPermission(actor.id, "roles.manage");
    const { id } = IdParams.parse(req.params);
    const body = RoleBody.parse(req.body);
    const [role] = await db.select().from(schema.roles).where(eq(schema.roles.id, id));
    if (!role) throw notFound("Role not found.");
    if (role.builtInKey) throw badRequest("Built-in roles cannot be changed. Copy the role instead.");
    const old = (await db.select().from(schema.rolePermissions).where(eq(schema.rolePermissions.roleId, id))).map((p) => p.permission);
    const permissions = [...new Set(body.permissions)];
    await validateRolePermissions(actor.id, permissions, old.filter(isPermissionKey));
    const [nameTaken] = await db
      .select({ id: schema.roles.id })
      .from(schema.roles)
      .where(and(eq(schema.roles.name, body.name), sql`${schema.roles.id} <> ${id}`));
    if (nameTaken) throw conflict("A role with this name already exists.");
    await db.transaction(async (tx) => {
      await tx.update(schema.roles).set({ name: body.name, description: body.description }).where(eq(schema.roles.id, id));
      await tx.delete(schema.rolePermissions).where(eq(schema.rolePermissions.roleId, id));
      if (permissions.length) await tx.insert(schema.rolePermissions).values(permissions.map((permission) => ({ roleId: id, permission })));
    });
    clearAccessCache();
    await audit(req, "role.changed", { type: "role", id }, {
      before: { name: role.name, description: role.description, permissions: old },
      after: { name: body.name, description: body.description, permissions },
    });
    return { ok: true };
  });

  app.delete("/api/admin/roles/:id", { preHandler: requirePermission("roles.manage") }, async (req) => {
    const actor = actorOf(req);
    await assertPermission(actor.id, "roles.manage");
    const { id } = IdParams.parse(req.params);
    const [role] = await db.select().from(schema.roles).where(eq(schema.roles.id, id));
    if (!role) throw notFound("Role not found.");
    if (role.builtInKey) throw badRequest("Built-in roles cannot be deleted.");
    const old = (await db.select().from(schema.rolePermissions).where(eq(schema.rolePermissions.roleId, id))).map((p) => p.permission);
    await validateRolePermissions(actor.id, [], old.filter(isPermissionKey));
    const auth = await getSetting("auth");
    if (auth.entra.defaultRoleId === id) throw conflict("This role is the default role for new users. Pick another default role first.");
    const [inUse] = await db.select({ n: count() }).from(schema.userRoles).where(eq(schema.userRoles.roleId, id));
    if ((inUse?.n ?? 0) > 0) throw conflict("Remove this role from its users first.");
    await db.delete(schema.roles).where(eq(schema.roles.id, id));
    clearAccessCache();
    await audit(req, "role.deleted", { type: "role", id }, { name: role.name, permissions: old });
    return { ok: true };
  });

  // --- Audit log ----------------------------------------------------------

  app.get("/api/admin/audit", { preHandler: requirePermission("audit.view") }, async (req): Promise<AuditEntryDto[]> => {
    const q = z
      .object({ before: z.coerce.number().int().positive().optional(), limit: z.coerce.number().int().min(1).max(200).default(50) })
      .parse(req.query);
    const rows = await db
      .select({
        id: schema.auditLog.id,
        at: schema.auditLog.at,
        actor: schema.users.displayName,
        action: schema.auditLog.action,
        targetType: schema.auditLog.targetType,
        targetId: schema.auditLog.targetId,
        details: schema.auditLog.details,
        ip: schema.auditLog.ip,
      })
      .from(schema.auditLog)
      .leftJoin(schema.users, eq(schema.users.id, schema.auditLog.actorUserId))
      .where(q.before ? lt(schema.auditLog.id, q.before) : undefined)
      .orderBy(desc(schema.auditLog.id))
      .limit(q.limit);
    return rows.map((r) => ({ ...r, at: r.at.toISOString() }));
  });
};
