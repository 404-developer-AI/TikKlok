import type { FastifyRequest } from "fastify";
import { db, schema } from "../db/index.js";
import { recordSignal } from "../security/detector.js";
import { normalizeIp } from "../security/ip.js";

/**
 * Audit actions that count as a failed sign-in for IP blocking. Every sign-in
 * flow audits its failures with one of these, so new flows are covered too.
 */
const FAILED_SIGN_IN_ACTIONS: ReadonlySet<string> = new Set(["auth.login_failed", "auth.login_refused"]);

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
  if (req && FAILED_SIGN_IN_ACTIONS.has(action)) recordSignal(req.ip, "failed_login");
  await db.insert(schema.auditLog).values({
    action,
    actorUserId: actorUserId ?? req?.user?.id ?? null,
    targetType: target?.type ?? null,
    targetId: target?.id ?? null,
    details: details ?? null,
    ip: req ? (normalizeIp(req.ip) ?? req.ip) : null,
  });
}
