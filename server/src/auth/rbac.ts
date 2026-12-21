import { BUILT_IN_ROLES, PERMISSIONS, type PermissionKey } from "@tikklok/shared";
import { and, eq, inArray, sql } from "drizzle-orm";
import type { FastifyReply, FastifyRequest } from "fastify";
import { db, schema, type Db, type Tx } from "../db/index.js";
import { forbidden, unauthorized } from "../lib/errors.js";

/**
 * Effective permissions = union of the permissions of every role a user has,
 * directly or through a group. Read from the database (cached a few seconds),
 * never from the cookie. See docs/ROLES-PERMISSIONS.md.
 */
export interface Access {
  permissions: Set<string>;
  isAdmin: boolean;
  roleIds: Set<string>;
}

const CACHE_MS = 5000;
const cache = new Map<string, { access: Access; at: number }>();

export function clearAccessCache(userId?: string): void {
  if (userId) cache.delete(userId);
  else cache.clear();
}

/** Role ids of a user: direct and through groups. */
export async function effectiveRoleIds(userId: string): Promise<string[]> {
  const result = await db.execute<{ role_id: string }>(sql`
    SELECT role_id FROM user_roles WHERE user_id = ${userId}
    UNION
    SELECT gr.role_id FROM group_roles gr
    JOIN group_members gm ON gm.group_id = gr.group_id
    WHERE gm.user_id = ${userId}
  `);
  return result.rows.map((r) => r.role_id);
}

export async function getAccess(userId: string): Promise<Access> {
  const hit = cache.get(userId);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.access;

  const roleIds = await effectiveRoleIds(userId);
  const access: Access = { permissions: new Set(), isAdmin: false, roleIds: new Set(roleIds) };
  if (roleIds.length) {
    const [perms, roleRows] = await Promise.all([
      db
        .selectDistinct({ permission: schema.rolePermissions.permission })
        .from(schema.rolePermissions)
        .where(inArray(schema.rolePermissions.roleId, roleIds)),
      db
        .select({ builtInKey: schema.roles.builtInKey })
        .from(schema.roles)
        .where(inArray(schema.roles.id, roleIds)),
    ]);
    // Keys the code no longer knows are ignored.
    const known = new Set<string>(PERMISSIONS.map((p) => p.key));
    for (const p of perms) if (known.has(p.permission)) access.permissions.add(p.permission);
    access.isAdmin = roleRows.some((r) => r.builtInKey === "admin");
  }
  cache.set(userId, { access, at: Date.now() });
  return access;
}

/** Fastify preHandler: the user must be signed in. */
export async function requireAuth(req: FastifyRequest): Promise<void> {
  if (!req.user) throw unauthorized();
}

/** Fastify preHandler factory: the user must hold every listed permission. */
export function requirePermission(...keys: PermissionKey[]) {
  return async (req: FastifyRequest, _reply: FastifyReply): Promise<void> => {
    if (!req.user) throw unauthorized();
    const access = await getAccess(req.user.id);
    if (!keys.every((k) => access.permissions.has(k))) throw forbidden();
  };
}

/** Service-level check, to call again inside service methods (defense in depth). */
export async function assertPermission(userId: string, key: PermissionKey): Promise<void> {
  const access = await getAccess(userId);
  if (!access.permissions.has(key)) throw forbidden();
}

export async function adminRoleId(): Promise<string> {
  const [row] = await db.select({ id: schema.roles.id }).from(schema.roles).where(eq(schema.roles.builtInKey, "admin"));
  if (!row) throw new Error("Built-in admin role is missing");
  return row.id;
}

/** Active users that hold the Admin role (directly or through a group). */
export async function activeAdminUserIds(exec: Db | Tx = db): Promise<string[]> {
  const result = await exec.execute<{ user_id: string }>(sql`
    SELECT u.id AS user_id FROM users u
    WHERE u.is_active AND (
      EXISTS (SELECT 1 FROM user_roles ur JOIN roles r ON r.id = ur.role_id
              WHERE ur.user_id = u.id AND r.built_in_key = 'admin')
      OR EXISTS (SELECT 1 FROM group_members gm JOIN group_roles gr ON gr.group_id = gm.group_id
                 JOIN roles r ON r.id = gr.role_id
                 WHERE gm.user_id = u.id AND r.built_in_key = 'admin')
    )
  `);
  return result.rows.map((r) => r.user_id);
}

/** Writes the built-in roles from code to the database. Runs on every start. */
export async function syncBuiltInRoles(): Promise<void> {
  await db.transaction(async (tx) => {
    for (const def of BUILT_IN_ROLES) {
      const [existing] = await tx.select().from(schema.roles).where(eq(schema.roles.builtInKey, def.key));
      let roleId: string;
      if (existing) {
        roleId = existing.id;
        await tx
          .update(schema.roles)
          .set({ name: def.name, description: def.description })
          .where(eq(schema.roles.id, roleId));
      } else {
        const [created] = await tx
          .insert(schema.roles)
          .values({ name: def.name, description: def.description, builtInKey: def.key })
          .returning({ id: schema.roles.id });
        roleId = created!.id;
      }
      await tx.delete(schema.rolePermissions).where(eq(schema.rolePermissions.roleId, roleId));
      if (def.permissions.length) {
        await tx
          .insert(schema.rolePermissions)
          .values(def.permissions.map((permission) => ({ roleId, permission })));
      }
    }
  });
  clearAccessCache();
}

export async function roleIdByBuiltInKey(key: string): Promise<string | null> {
  const [row] = await db
    .select({ id: schema.roles.id })
    .from(schema.roles)
    .where(and(eq(schema.roles.builtInKey, key)));
  return row?.id ?? null;
}
