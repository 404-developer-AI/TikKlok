import type { FastifyRequest } from "fastify";
import { db, schema } from "../db/index.js";

/**
 * Writes one audit entry. Never put secrets or passwords in `details`.
 */
export async function audit(
  req: FastifyRequest | null,
  action: string,
  target?: { type: string; id: string } | null,
  details?: Record<string, unknown> | null,
  actorUserId?: string | null,
): Promise<void> {
  await db.insert(schema.auditLog).values({
    action,
    actorUserId: actorUserId ?? req?.user?.id ?? null,
    targetType: target?.type ?? null,
    targetId: target?.id ?? null,
    details: details ?? null,
    ip: req?.ip ?? null,
  });
}
